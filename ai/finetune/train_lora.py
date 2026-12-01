"""QLoRA 파인튜닝 (Kaggle T4 기준으로 메모리·버전 문제를 반영한 버전).

실행: python train_lora.py --model Qwen/Qwen2.5-3B-Instruct --epochs 2 --out lora-3b
- 정답(assistant) 토큰에만 loss. 프롬프트는 마스킹.
- prepare_model_for_kbit_training(임베딩·출력층 fp32 업캐스트)은 쓰지 않는다: T4 메모리 초과 원인이었음.
- transformers 5.x에서 바뀐 인자는 TrainingArguments 시그니처로 걸러서 넘긴다.
"""
import argparse, inspect, json, torch
from torch.utils.data import Dataset
from transformers import (AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig,
                          Trainer, TrainingArguments)
from peft import LoraConfig, get_peft_model

ap = argparse.ArgumentParser()
ap.add_argument("--model", default="Qwen/Qwen2.5-3B-Instruct")
ap.add_argument("--train", default="out/train.jsonl")
ap.add_argument("--val", default="out/val.jsonl")
ap.add_argument("--out", default="lora-out")
ap.add_argument("--epochs", type=float, default=2)
ap.add_argument("--lr", type=float, default=2e-4)
ap.add_argument("--max-len", type=int, default=2800)
ap.add_argument("--rank", type=int, default=16)
ap.add_argument("--accum", type=int, default=16)
ap.add_argument("--limit", type=int, default=0, help="학습 데이터 앞 N건만 사용(속도 시험용)")
a = ap.parse_args()

tok = AutoTokenizer.from_pretrained(a.model, trust_remote_code=True)
if tok.pad_token is None:
    tok.pad_token = tok.eos_token


class SFT(Dataset):
    def __init__(self, path, limit=0):
        self.items, skipped = [], 0
        for l in open(path):
            if limit and len(self.items) >= limit:
                break
            m = json.loads(l)["messages"]
            prompt = tok.apply_chat_template(m[:2], tokenize=False, add_generation_prompt=True)
            p = tok(prompt, add_special_tokens=False)["input_ids"]
            c = tok(m[2]["content"] + tok.eos_token, add_special_tokens=False)["input_ids"]
            if len(p) + len(c) > a.max_len:
                skipped += 1
                continue
            self.items.append((p + c, [-100] * len(p) + c))
        print(f"{path}: {len(self.items)}건 (길이 초과 제외 {skipped})", flush=True)

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        ids, lab = self.items[i]
        return {"input_ids": ids, "labels": lab}


def collate(batch):
    n = max(len(b["input_ids"]) for b in batch)
    pad = tok.pad_token_id
    return {
        "input_ids": torch.tensor([b["input_ids"] + [pad] * (n - len(b["input_ids"])) for b in batch]),
        "labels": torch.tensor([b["labels"] + [-100] * (n - len(b["labels"])) for b in batch]),
        "attention_mask": torch.tensor([[1] * len(b["input_ids"]) + [0] * (n - len(b["input_ids"])) for b in batch]),
    }


use_bf16 = torch.cuda.is_available() and torch.cuda.is_bf16_supported()
dtype = torch.bfloat16 if use_bf16 else torch.float16
model = AutoModelForCausalLM.from_pretrained(
    a.model, trust_remote_code=True, dtype=dtype, device_map={"": 0},
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                           bnb_4bit_compute_dtype=dtype, bnb_4bit_use_double_quant=True))
model.config.use_cache = False
model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
model.enable_input_require_grads()
model = get_peft_model(model, LoraConfig(r=a.rank, lora_alpha=2 * a.rank, lora_dropout=0.05,
                                         target_modules="all-linear", task_type="CAUSAL_LM"))
model.print_trainable_parameters()

train_ds, val_ds = SFT(a.train, a.limit), SFT(a.val, a.limit and max(8, a.limit // 8))
steps = max(1, int(len(train_ds) / a.accum * a.epochs))
kw = dict(output_dir=a.out, num_train_epochs=a.epochs, learning_rate=a.lr, lr_scheduler_type="cosine",
          warmup_steps=max(1, int(steps * 0.05)), per_device_train_batch_size=1,
          per_device_eval_batch_size=1, gradient_accumulation_steps=a.accum,
          bf16=use_bf16, fp16=not use_bf16, logging_steps=1, eval_strategy="epoch",
          save_strategy="epoch", save_total_limit=2, report_to="none",
          remove_unused_columns=False, optim="paged_adamw_8bit")
ok = set(inspect.signature(TrainingArguments.__init__).parameters)
dropped = [k for k in kw if k not in ok]
if dropped:
    print("버전 호환: 지원하지 않아 제외한 인자", dropped, flush=True)
args = TrainingArguments(**{k: v for k, v in kw.items() if k in ok})
print(f"총 스텝 약 {steps}", flush=True)
Trainer(model=model, args=args, train_dataset=train_ds, eval_dataset=val_ds,
        data_collator=collate).train()
model.save_pretrained(a.out)
tok.save_pretrained(a.out)
print("저장:", a.out, flush=True)

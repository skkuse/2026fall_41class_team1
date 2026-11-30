"""학습한 LoRA로 추론 → preds.jsonl (eval_preds.py로 채점). GPU 환경에서 실행(로컬 미검증).

사용: python infer_hf.py --adapter lora-out --test out/test.jsonl --pred preds_ft.jsonl [--runs 1] [--temperature 0]
- --runs 5 --temperature 0.7 로 돌리면 반복 일관성 지표가 계산된다.
- 형식 강제 디코딩은 아직 없음: 위반은 eval_preds의 규칙 검증이 잡는다.
"""
import argparse, json, torch
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from peft import PeftModel

ap = argparse.ArgumentParser()
ap.add_argument("--model", default="Qwen/Qwen2.5-7B-Instruct")
ap.add_argument("--adapter", default=None, help="없으면 기본 모델(zero-shot 기준선)")
ap.add_argument("--test", default="out/test.jsonl")
ap.add_argument("--pred", default="preds.jsonl")
ap.add_argument("--runs", type=int, default=1)
ap.add_argument("--temperature", type=float, default=0.0)
ap.add_argument("--max-new", type=int, default=900)
a = ap.parse_args()

tok = AutoTokenizer.from_pretrained(a.model, trust_remote_code=True)
dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
model = AutoModelForCausalLM.from_pretrained(
    a.model, trust_remote_code=True, torch_dtype=dtype, device_map="auto",
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                           bnb_4bit_compute_dtype=dtype))
if a.adapter:
    model = PeftModel.from_pretrained(model, a.adapter)
model.eval()

with open(a.pred, "w") as out:
    for l in open(a.test):
        x = json.loads(l)
        prompt = tok.apply_chat_template(x["messages"][:2], tokenize=False, add_generation_prompt=True)
        ids = tok(prompt, return_tensors="pt", add_special_tokens=False).to(model.device)
        for _ in range(a.runs):
            kw = dict(do_sample=True, temperature=a.temperature, top_p=0.95) if a.temperature > 0 else dict(do_sample=False)
            with torch.no_grad():
                g = model.generate(**ids, max_new_tokens=a.max_new, pad_token_id=tok.pad_token_id or tok.eos_token_id, **kw)
            text = tok.decode(g[0][ids["input_ids"].shape[1]:], skip_special_tokens=True)
            out.write(json.dumps({"id": x["id"], "output": text}, ensure_ascii=False) + "\n")
            out.flush()
print("저장:", a.pred)

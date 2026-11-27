import argparse
import json
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from llama_cpp import Llama

MODEL_REPOSITORY = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
MODEL_FILE = "*q4_k_m.gguf"
MODEL_LABEL = "Qwen2.5-0.5B-Instruct · Q4_K_M"
DIMENSIONS = {
    "codeQuality": "Code quality",
    "functionalCompleteness": "Functional completeness",
    "apiHealth": "API health",
    "testingReadiness": "Testing readiness",
    "documentationHealth": "Documentation health",
    "developmentProgress": "Development progress",
}
METHODOLOGIES = ("Agile", "Waterfall", "V-Model")
PHASES = ("Planning", "Design", "Development", "Testing", "Deployment")
WEIGHTS = {
    "Agile": {
        "codeQuality": 0.22,
        "functionalCompleteness": 0.20,
        "apiHealth": 0.12,
        "testingReadiness": 0.18,
        "documentationHealth": 0.10,
        "developmentProgress": 0.18,
    },
    "Waterfall": {
        "codeQuality": 0.17,
        "functionalCompleteness": 0.20,
        "apiHealth": 0.12,
        "testingReadiness": 0.20,
        "documentationHealth": 0.18,
        "developmentProgress": 0.13,
    },
    "V-Model": {
        "codeQuality": 0.17,
        "functionalCompleteness": 0.18,
        "apiHealth": 0.12,
        "testingReadiness": 0.24,
        "documentationHealth": 0.14,
        "developmentProgress": 0.15,
    },
}
PHASE_GATES = {
    "Planning": {"functionalCompleteness": 55, "documentationHealth": 45, "developmentProgress": 20},
    "Design": {"functionalCompleteness": 65, "apiHealth": 55, "documentationHealth": 55},
    "Development": {"codeQuality": 65, "functionalCompleteness": 60, "apiHealth": 55},
    "Testing": {"codeQuality": 70, "functionalCompleteness": 70, "apiHealth": 65, "testingReadiness": 70},
    "Deployment": {"codeQuality": 75, "apiHealth": 75, "testingReadiness": 85, "documentationHealth": 70, "developmentProgress": 90},
}


def load_model() -> Llama:
    print(f"Loading {MODEL_LABEL} from {MODEL_REPOSITORY}…", flush=True)
    model = Llama.from_pretrained(
        repo_id=MODEL_REPOSITORY,
        filename=MODEL_FILE,
        n_ctx=2048,
        n_threads=4,
        verbose=False,
    )
    print(f"{MODEL_LABEL} is ready for local inference.", flush=True)
    return model


def validate_payload(payload: Any) -> tuple[str, str, dict[str, int]]:
    if not isinstance(payload, dict):
        raise ValueError("Expected a JSON object.")

    methodology = payload.get("methodology")
    phase = payload.get("phase")
    metrics = payload.get("metrics")

    if methodology not in METHODOLOGIES or phase not in PHASES:
        raise ValueError("Methodology or phase is not supported.")
    if not isinstance(metrics, dict) or set(metrics) != set(DIMENSIONS):
        raise ValueError("All six engineering scores are required.")

    normalized: dict[str, int] = {}
    for key, value in metrics.items():
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 100:
            raise ValueError("Engineering scores must be numbers from 0 to 100.")
        normalized[key] = round(value)

    return methodology, phase, normalized


ACTION_GUIDANCE = {
    "codeQuality": "Review the highest-risk module and record the most important maintainability fixes.",
    "functionalCompleteness": "Map acceptance criteria to working flows and close the highest-impact incomplete requirement.",
    "apiHealth": "Exercise critical endpoints for contract and error handling, then document the results.",
    "testingReadiness": "Add automated coverage for the highest-risk user journey and rerun the suite before advancing.",
    "documentationHealth": "Update setup, architecture, and phase exit criteria so another contributor can reproduce the current state.",
    "developmentProgress": "Break remaining work into owner-assigned milestones and update completion evidence as each is finished.",
}


def create_prompt(methodology: str, phase: str, metrics: dict[str, int]) -> tuple[dict[str, Any], list[str]]:
    quality = round(sum(metrics[key] * weight for key, weight in WEIGHTS[methodology].items()))
    gates = [
        {
            "key": key,
            "dimension": DIMENSIONS[key],
            "score": metrics[key],
            "required": threshold,
            "passed": metrics[key] >= threshold,
        }
        for key, threshold in PHASE_GATES[phase].items()
    ]
    compliance = round(sum(gate["passed"] for gate in gates) / len(gates) * 100) if gates else 100
    readiness = round(quality * 0.45 + compliance * 0.30 + metrics["developmentProgress"] * 0.25)
    failed_gates = sorted((gate for gate in gates if not gate["passed"]), key=lambda gate: gate["score"])
    weak_dimensions = sorted(metrics, key=metrics.get)
    focus_keys = [gate["key"] for gate in failed_gates]
    focus_keys.extend(key for key in weak_dimensions if key not in focus_keys)
    focus_keys = focus_keys[:3]
    context = {
        "methodology": methodology,
        "phase": phase,
        "scores": {
            "softwareQuality": quality,
            "sdlcCompliance": compliance,
            "projectReadiness": readiness,
        },
        "phaseGates": gates,
        "focusOptions": [
            {
                "index": index,
                "key": key,
                "dimension": DIMENSIONS[key],
                "score": metrics[key],
                "phaseGate": next((gate["required"] for gate in gates if gate["key"] == key), None),
            }
            for index, key in enumerate(focus_keys, start=1)
        ],
    }
    return context, focus_keys


class RecommendationHandler(BaseHTTPRequestHandler):
    model: Llama
    model_lock = threading.Lock()

    def send_json(self, status: HTTPStatus, body: dict[str, Any]) -> None:
        encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self) -> None:
        if self.path == "/health":
            self.send_json(HTTPStatus.OK, {"status": "ready", "model": MODEL_LABEL})
            return
        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Not found."})

    def do_POST(self) -> None:
        if self.path != "/recommend":
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Not found."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length <= 0 or content_length > 16_384:
                raise ValueError("Request size is invalid.")
            payload = json.loads(self.rfile.read(content_length))
            methodology, phase, metrics = validate_payload(payload)
        except (ValueError, TypeError, json.JSONDecodeError) as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return

        context, focus_keys = create_prompt(methodology, phase, metrics)
        priorities = focus_keys
        source = "rules"
        try:
            with self.model_lock:
                result = self.model.create_chat_completion(
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are a local prioritization model. Return only a JSON object with one key, "
                                "priority. Its value must be the 1-based integer index of the single most urgent "
                                "option in focusOptions. Do not return any other text or invent an option."
                            ),
                        },
                        {"role": "user", "content": json.dumps(context, ensure_ascii=False)},
                    ],
                    response_format={"type": "json_object"},
                    max_tokens=24,
                    temperature=0.1,
                    top_p=0.8,
                    repeat_penalty=1.05,
                )
            content = result["choices"][0]["message"].get("content")
            ranked = json.loads(content) if isinstance(content, str) else None
            candidate = ranked.get("priority") if isinstance(ranked, dict) else None
            if isinstance(candidate, int) and not isinstance(candidate, bool) and 1 <= candidate <= len(focus_keys):
                selected = focus_keys[candidate - 1]
                priorities = [selected, *(key for key in focus_keys if key != selected)]
                source = "local-llm"
        except Exception as error:
            print(f"Local priority ranking failed; using score order: {error}", flush=True)

        gate_requirements = {gate["key"]: gate["required"] for gate in context["phaseGates"]}
        recommendation = "\n\n".join(
            f"{index}. {DIMENSIONS[key]} ({metrics[key]}/100): {ACTION_GUIDANCE[key]}"
            + (f" Phase-gate target: {gate_requirements[key]}/100." if key in gate_requirements and metrics[key] < gate_requirements[key] else "")
            for index, key in enumerate(priorities, start=1)
        )
        note = (
            f"{MODEL_LABEL} · local. Qwen ranked verified focus areas; actions and thresholds are score-derived."
            if source == "local-llm"
            else "Local Qwen ranking was unavailable or invalid; actions are ordered by the verified score gaps."
        )
        self.send_json(
            HTTPStatus.OK,
            {
                "recommendation": recommendation,
                "model": MODEL_LABEL,
                "source": source,
                "note": note,
            },
        )

    def log_message(self, format_string: str, *args: Any) -> None:
        print(f"[local-model] {format_string % args}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Local FlowVerify recommendation model")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()

    RecommendationHandler.model = load_model()
    server = ThreadingHTTPServer((args.host, args.port), RecommendationHandler)
    print(f"Local inference service listening on {args.host}:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()

# FINOS CALM 1.3 + AI-DLC Brownfield Orchestrator POC

A TypeScript orchestrator and interactive HTML dashboard demonstrating how to connect a legacy **Spring Boot (`spring-petclinic`)** brownfield codebase to a **FINOS CALM 1.3** Architecture-as-Code and **AI-DLC** workflow.

## What This POC Demonstrates

| Evaluation Area | Implementation | Key Design Choice |
|---|---|---|
| **Brownfield Integration** | `src/discovery/springBootScanner.ts` + `repos/spring-petclinic/` | Statically scans `pom.xml`, `@Controller`, `@Entity`, `@Repository`, and Thymeleaf templates into a live CALM 1.3 JSON graph with zero changes to legacy code. |
| **Token Consumption** | `src/orchestrator/tokenManager.ts` | Performs 1-hop CALM relationship-graph pruning + hard token budgets, cutting prompt size significantly vs. naive full-repo prompts. |
| **Technical Standards** | `standards/calm-node-standard.schema.json` + `src/governance/standardsValidator.ts` | Runs deterministic **Ajv JSON Schema 2020-12** validation + security/architecture control gates (TLS 1.3, PII redaction before LLM egress, no UI-to-DB access, `/api/v1/*` versioning). |
| **Context Catalog** | `src/catalog/contextCatalog.ts` | Maps every CALM `unique-id` to compact summaries, endpoints, PII classification, graph neighbors, and source token weights. |
| **Hierarchy-Level Rules** | `standards/enterprise-rules.json` + `src/governance/hierarchyEngine.ts` | Resolves **Enterprise -> Domain -> System -> Node** precedence, blocks attempts to weaken `MANDATORY` parent rules, and embeds controls into the CALM artifact for downstream propagation. |

## Quick Start (30 Seconds)

```bash
npm install
npm run dev
```

Open **http://localhost:3000** in your browser.

> **Live Repo Scan Ready Out-of-the-Box:** `repos/spring-petclinic/` is pre-bundled with the Spring Boot 3 PetClinic Maven/Java/JPA/Thymeleaf structure so `live-repo-scan` runs immediately offline.
> To replace it with a fresh clone from GitHub (`https://github.com/spring-projects/spring-petclinic.git`), run:
> ```bash
> npm run sync-repo
> ```

## Optional: Connect Any Live LLM

By default, the orchestrator runs in **Deterministic CALM Engine** mode so reviewers do not need API credentials. To test live LLM generation, set:

```bash
LLM_API_KEY=your_key_here LLM_MODEL=gpt-4o-mini npm run dev
```

## 3-Minute Demo Walkthrough

1. **Brownfield Discovery & Context Catalog:** Point out the header badge (`live-repo-scan`) and the Context Catalog table showing scanned Spring controllers, PII tags, and token weights.
2. **Add New Feature (PetCare AI Chatbot) — Compliant Flow:** Click **Run Compliant Orchestration** to view 1-hop pruned nodes, token savings meter, inherited 4-tier hierarchy rules, passed JSON Schema 2020-12 checks, and the non-invasive Spring Boot 3 integration plan (`/api/v1/chatbot/query` + `PiiRedactionFilter`).
3. **Deterministic Guardrail Test — Non-Compliant Flow:** Click **Simulate Non-Compliant Proposal** to show the orchestrator blocking downstream override attempts of `MANDATORY` rules, insecure `http` links (`ENT-SEC-001`), missing PII redaction (`ENT-DATA-002`), unversioned endpoints (`SYS-PET-001`), and UI-to-DB anti-patterns (`ENT-ARCH-003`).


## One-Command FINOS CALM CLI Demo (`npm run demo:cli`)

Requires **Node.js 22.18+** (uses your global `calm` binary if installed, or automatically falls back to `npx --yes @finos/calm-cli`).

```bash
npm run demo:cli
```

This single command runs the full 6-step terminal demonstration:
1. Exports `calm-artifacts/arch-v1-baseline.json`, `arch-v2-chatbot.json`, and `arch-v2-noncompliant.json` directly from the TypeScript orchestrator.
2. Runs `calm validate -a` (Core CALM 1.3 schema validation).
3. Runs `calm validate -p standards/petclinic-ai-governance.pattern.json` on the **compliant** chatbot architecture (**PASS**).
4. Runs `calm validate -p standards/petclinic-ai-governance.pattern.json` on the **non-compliant** fixture (**EXPECTED FAIL** — proves CI/CD blocking).
5. Runs `calm diff` between brownfield v1 and AI Chatbot v2.
6. Runs `calm docify` (generates living Markdown + Mermaid docs in `calm-artifacts/docs/`) and `calm generate -p standards/new-ai-service.pattern.json` (generates a governed scaffold in `calm-artifacts/generated-scaffold.json`).

A ready-to-use CI/CD pipeline is also included at `.github/workflows/calm-governance-gate.yml`.

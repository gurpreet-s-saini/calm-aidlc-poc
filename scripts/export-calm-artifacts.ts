import fs from "node:fs";
import path from "node:path";
import { discoverSpringBootToCalm } from "../src/discovery/springBootScanner";
import { embedHierarchyControlsIntoCalm, resolveDownstreamPolicy } from "../src/governance/hierarchyEngine";
import { CalmOrchestrator } from "../src/orchestrator/calmOrchestrator";

export async function exportCalmArtifacts(outputDir = path.resolve(process.cwd(), "calm-artifacts")) {
  fs.mkdirSync(outputDir, { recursive: true });

  const discovery = discoverSpringBootToCalm();
  const baselinePolicy = resolveDownstreamPolicy(discovery.architecture, "owner-controller");
  const baselineArch = embedHierarchyControlsIntoCalm(discovery.architecture, baselinePolicy);

  const orchestrator = new CalmOrchestrator();

  const compliantResult = await orchestrator.orchestrateFeature(discovery.architecture, {
    featureName: "PetCare AI Chatbot",
    featureGoal: "Add an AI Chatbot to Spring PetClinic while preserving legacy MVC routes and enforcing PII redaction.",
    targetNodeIds: ["petclinic-web-ui", "visit-controller"],
    tokenBudget: 1600,
    simulateNonCompliant: false
  });

  const nonCompliantResult = await orchestrator.orchestrateFeature(discovery.architecture, {
    featureName: "PetCare AI Chatbot (Non-Compliant Test)",
    featureGoal: "Simulate an unguarded LLM output proposing HTTP, missing PII redaction, and UI->DB access.",
    targetNodeIds: ["petclinic-web-ui", "visit-controller"],
    tokenBudget: 1600,
    simulateNonCompliant: true
  });

  const files = {
    baseline: path.join(outputDir, "arch-v1-baseline.json"),
    compliant: path.join(outputDir, "arch-v2-chatbot.json"),
    nonCompliant: path.join(outputDir, "arch-v2-noncompliant.json")
  };

  fs.writeFileSync(files.baseline, JSON.stringify(baselineArch, null, 2) + "\n");
  fs.writeFileSync(files.compliant, JSON.stringify(compliantResult.mergedArchitecture, null, 2) + "\n");
  fs.writeFileSync(files.nonCompliant, JSON.stringify(nonCompliantResult.mergedArchitecture, null, 2) + "\n");

  console.log(`Exported CALM 1.3 artifacts (${discovery.discoverySource}, ${discovery.scannedFileCount} files scanned):`);
  console.log(`  - ${path.relative(process.cwd(), files.baseline)}`);
  console.log(`  - ${path.relative(process.cwd(), files.compliant)} (Token savings: ${compliantResult.tokenTelemetry.savingsPercent}%)`);
  console.log(`  - ${path.relative(process.cwd(), files.nonCompliant)} (${nonCompliantResult.validationReport.violations.length} local gate violations)`);

  return files;
}

if (require.main === module) {
  exportCalmArtifacts().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

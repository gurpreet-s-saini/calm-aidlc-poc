import express from "express";
import path from "path";
import { discoverSpringBootToCalm } from "./discovery/springBootScanner";
import { buildContextCatalog } from "./catalog/contextCatalog";
import { embedHierarchyControlsIntoCalm, resolveDownstreamPolicy } from "./governance/hierarchyEngine";
import { validateAgainstStandardsAndRules } from "./governance/standardsValidator";
import { CalmOrchestrator } from "./orchestrator/calmOrchestrator";

const app = express();
app.use(express.json());
app.use(express.static(path.resolve(process.cwd(), "public")));

const orchestrator = new CalmOrchestrator();

app.get("/api/discovery", (_req, res) => {
  const discovery = discoverSpringBootToCalm();
  const catalog = buildContextCatalog(discovery.architecture);
  const policy = resolveDownstreamPolicy(discovery.architecture, "owner-controller");
  const governedArch = embedHierarchyControlsIntoCalm(discovery.architecture, policy);
  const validation = validateAgainstStandardsAndRules(governedArch, policy);

  res.json({
    discoverySource: discovery.discoverySource,
    repoLocation: discovery.repoLocation,
    scannedFileCount: discovery.scannedFileCount,
    discoveredEntities: discovery.discoveredEntities,
    discoveredRepositories: discovery.discoveredRepositories,
    architecture: governedArch,
    catalog,
    baselinePolicy: policy,
    validation
  });
});

app.get("/api/policy/:nodeId", (req, res) => {
  const { architecture } = discoverSpringBootToCalm();
  const policy = resolveDownstreamPolicy(architecture, req.params.nodeId);
  res.json(policy);
});

app.post("/api/orchestrate", async (req, res) => {
  try {
    const { architecture } = discoverSpringBootToCalm();
    const result = await orchestrator.orchestrateFeature(architecture, {
      featureName: req.body.featureName || "PetCare AI Chatbot",
      featureGoal:
        req.body.featureGoal ||
        "Add an AI Chatbot to Spring PetClinic for pet care Q&A and appointment guidance while preserving legacy MVC routes.",
      targetNodeIds: req.body.targetNodeIds || ["petclinic-web-ui", "visit-controller"],
      tokenBudget: Number(req.body.tokenBudget || 1600),
      simulateNonCompliant: Boolean(req.body.simulateNonCompliant)
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`CALM + AI-DLC Orchestrator running at http://localhost:${PORT}`);
});

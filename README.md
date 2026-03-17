# Built with Sapiom

Real projects built on [Sapiom](https://sapiom.ai), the infrastructure platform that lets AI agents access, pay for, and operate any software service through a single API key.

Every project listed here runs on Sapiom's capability stack. One API key handles authentication, payments, and governance across all services. No vendor-by-vendor onboarding, no credential management, no separate billing dashboards.

---

## Projects

### Realism — Goal-execution interface

You describe what you want to exist and Realism builds a full live application for you. Not a mockup, not a document, a real app at a real URL with real data.

Built by one person in two days. Total cost from creation to testing to deployment was $30.

**Sapiom services used:** Web search (Linkup), deep search (You.com), page extraction, image generation (FLUX via FAL.ai), text-to-speech (ElevenLabs), LLM inference (Claude via OpenRouter), phone verification (Prelude), job scheduling (QStash), spend governance (spending rules)

**Cost examples:** Generating a full live app costs ~15-20 cents. Regenerating just the design is ~5 cents. A full research briefing with audio summary runs ~12 cents.

[Demo video](https://www.loom.com/share/3edfd2fc80c141328e1b1162021fb1ad) · [GitHub repo](https://github.com/sapiom/Showcase/tree/main/Realism) · [Live app](https://realism-iota.vercel.app)

---

## What makes these projects different

Every project in this repo would have required multiple vendor accounts, multiple billing relationships, and weeks of integration work without Sapiom. The pattern is the same across all of them: one API key replaces a stack of credentials, the agent picks the right service and pays for it automatically, and spending rules keep everything governed.

If you build something on Sapiom and want it featured here, open an issue with a link to your repo and a short description of what it does and which Sapiom services it uses.

---

## Get started

```bash
claude mcp add sapiom --transport http https://api.sapiom.ai/v1/mcp
```

Or grab an API key at [app.sapiom.ai](https://app.sapiom.ai) and check out the [docs](https://docs.sapiom.ai).

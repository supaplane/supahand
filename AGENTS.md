# Supahand

- Build from the product requirements. Keep third-party product names, screenshots, code and research artefacts out of the project. Preserve required dependency and model attribution.
- Use Australian English and the Fold design tokens. Keep controls accessible with keyboard, high contrast and reduced motion.
- Read the issue and check active branches before starting. Keep work reviewable and record exact checks, platform coverage and limitations.
- Exercise Guide with synthetic fixtures. Never inject input from Guide. Test providers with mocks unless an operator opts into a live run.
- Separate accessibility, capture, microphone, network and input grants. No raw observations, credentials, speech or model weights in Git.
- Use .tmp/ for local evidence.
- Publish PR evidence through the GitHub CLI: attach synthetic captures with `gh pr edit --attach`, publish a verified `verification-report` artifact with `gh pr-artifact publish`, and link the report from the PR body. See [evidence hygiene](docs/validation.md#evidence-hygiene-and-pr-publication).
- Avoid publishing releases or signing artefacts without an explicit release request.

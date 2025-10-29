# Rule Authoring Conventions

This document outlines how to write and maintain rule files in the codex.

## 1. Structure and Tone
- State rules as imperatives or prohibitions (e.g. “Use lowercase file names” or “Do not store secrets in code”). Provide a rationale when not obvious.
- Use concise language and bullet points for clarity. Include examples where helpful.
- Keep rules focused; if a rule covers multiple topics, split it into separate rules.

## 2. Documentation and Citations
- Reference external documentation or reliable sources when justifying rules. For example, cite official Convex or OpenAI docs using the tether ID format (e.g. ).
- Do not invent rules without a basis. If unsure, research current best practices before adding a rule.

## 3. Enforceability
- Indicate whether a rule is enforceable by automated tooling (e.g. linting, tests). Mark these with `[Enforceable]` in the text.
- For enforceable rules, consider creating corresponding scripts or CI checks (e.g. to verify file naming conventions).

## 4. Maintenance
- Update rules as underlying libraries or SDKs evolve. Review rules at least quarterly.
- Deprecate outdated rules by noting their status and replacing them with updated guidance.
- When adding a new rule file, add it to `index.md` with a short description.

## 5. Naming Conventions
- Rule file names must be lowercase with hyphens, matching the topic (e.g. `convex-conventions.md`).
- Provide a succinct top-level header (#) that matches the file name in Title Case (e.g. `# Convex Conventions`).

## 6. Contributions
- When contributing new rules, create a pull request and tag relevant reviewers.
- Include examples, citations, and tests when applicable.

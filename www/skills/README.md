# Skills for Code Agent

These skill folders come from the `skills` folder of https://github.com/anthropics/skills.
Each folder has a `SKILL.md` (instructions, with YAML frontmatter) and the license file
(`LICENSE.txt`) that the original skill ships with. The license terms there still apply.

`index.json` is read by `skills.js`. It lists each skill with a short summary, the words
that attach it automatically, and the files that belong to it.

Left out on purpose, because Code Agent cannot run them in the browser:
- `scripts/` folders (Python, shell and JavaScript tools) and office XML schemas
- binary files (fonts, PDFs, images, archives)
- most of the `claude-api` reference set (about 2 MB); only the main files are included
- `THIRD_PARTY_NOTICES.md` of the original repo, which covers libraries used by those scripts

# How to use this folder

1. Unzip `routivra-website.zip` somewhere you keep projects.
2. Open Claude Code in the `routivra-website` folder: choose the folder in the Claude desktop app, or run `claude` in a terminal inside it.
3. Claude Code reads `CLAUDE.md` by itself. Paste this first message:

   > Read CLAUDE.md, docs/to-confirm.md and the design folder. Then do step 1 of the order of work, show me the result, and stop.

4. Review what it shows you. Then say "continue with step 2", and so on.
5. When you know a missing detail, write it in `docs/to-confirm.md` and tell Claude Code to update the site from it.

Claude Code needs Node.js for this project. If it is missing, ask Claude Code to help you install the version Astro currently requires.

To see the approved design at any time, open `design/pages/home.html` in your browser. The pages are linked together.

If you put the project on GitHub, make the repository private.

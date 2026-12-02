# Working on BotV from your phone and your computer

GitHub is the master copy. Your phone and your computer each pull changes from it and push changes to it.
Your computer **doesn't** need to be on or online for phone sessions to work.

```
  Phone (Claude app / claude.ai/code) ──┐
                                        ├──►  GitHub: BotF-Generic-APP
  Computer                           ───┘
```

## On your phone
1. Open the Claude app (or claude.ai/code) and start a new session.
2. Choose the **BotF-Generic-APP** repo and say you're working on **BotV**.
3. Claude works on its own `claude/...` branch and pushes it to GitHub. Your `main` branch isn't touched.
4. When you're happy, ask Claude to open a pull request. Then merge it on GitHub (the GitHub app works for this).

## On your computer
**Before you start:**
```
cd BotF-Generic-APP
git checkout main
git pull
```
**When you stop** (so your phone can see the work):
```
git add -A
git commit -m "what I changed"
git push
```
If your computer is offline when you finish, commit anyway and push as soon as it has internet again.
Nothing is lost; your phone just won't see that work until then.

## Avoiding conflicts
- Finish and merge (or push) on one device before you start on the other.
- If you get a conflict anyway, don't force-push. Ask Claude to help merge it.

# Clasp Deployment Checklist

## Pushing a code change

```bash
clasp push --force
```
Output must say `Pushed N files`. If it says `Skipping push` or `Script is already up to date`, the code was **not sent** — re-run with `--force`.

## Making it live (web app)

After every push:
1. Apps Script editor → **Deploy → Manage deployments**
2. Pencil icon → Version → **New version** → **Deploy**

## Confirming the fix is live

Run this in the Apps Script editor, selecting the function name from the dropdown:

```js
function verifyFix() {
  var src = yourFunctionName.toString();
  Logger.log(src.indexOf('expected string') !== -1); // must be true
}
```

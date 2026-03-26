# OnPress — Figma to WordPress

## Local Testing

1. Open **Figma Desktop App** (not browser — plugins require desktop)
2. Go to **Plugins → Development → Import plugin from manifest**
3. Select: `~/Desktop/GitHub/onpress/manifest.json`
4. Open any design file
5. Run: **Plugins → Development → OnPress**

### Dev workflow
```bash
npm run watch   # Auto-recompile on save
```
Then in Figma: **Plugins → Development → OnPress** (it reloads automatically).

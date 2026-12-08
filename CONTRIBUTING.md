# Contributing to Cine Compass

Thank you for helping improve Cine Compass!

## Development Setup

```bash
git clone https://github.com/SriSatyaLokesh/cine-compass.git
cd cine-compass
npm install
npm run dev
```

## Pull Request Workflow

1. Create a feature branch from `main` (never commit directly to `main`).
2. Keep changes focused and well-tested.
3. Verify locally before opening a PR:
   ```bash
   npm test
   npm run build
   ```
4. Open a Pull Request targeting `main` and describe what changed and how it was tested.

## Design Guidelines

- Keep the app **100% static-hostable** on GitHub Pages (zero backend requirements or bundled secret API keys).
- Preserve mobile-first ergonomics (`>= 44px` touch targets, safe-area insets, zero horizontal overflow at `360px`/`375px`, `prefers-reduced-motion` support).
- Use CSS tokens in `:root` in `src/styles.css` rather than inline hardcoded colors.

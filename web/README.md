# LOTUS website (Next.js)

Five screens built from the LOTUS designs, using Next.js 15 (App Router) and TypeScript.

| Route             | Screen                                   |
| ----------------- | ---------------------------------------- |
| `/`               | Get Started (Login / Sign up)            |
| `/login`          | Welcome Back! (login)                    |
| `/signup`         | Sign up – Step 1 (account details)       |
| `/signup/details` | Sign up – Step 2 (personal details)      |
| `/signup/terms`   | Almost done! – Step 3 (community rules)  |

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
# production
npm run build && npm start
```

## Notes

- **One screen, no scrolling.** The layout is drawn on a 1920 × 1000 canvas and scales to the
  window (see the top of `app/globals.css`), so every screen fits any desktop or laptop window.
- **Terms & Privacy Policy window.** `components/TermsModal.tsx` shows the full text from
  `LOTUS_Terms_of_Service_and_Privacy_Policy.docx` (stored in `content/terms.ts`). It opens from
  the "Terms of Service" / "Privacy Policy" links on the landing page and from both
  "Terms & Privacy Policy" links on step 3.
- **Step 3 rules box** uses the text from `Welcome to LOTUS.docx` (`content/communityRules.ts`).
- **Backend:** login, sign-up and social buttons are front-end only. Look for `TODO` comments
  in `app/login/page.tsx` and `app/signup/terms/page.tsx` to connect your API.
- Fill in `[Insert Date]`, support e-mail and website placeholders in `content/terms.ts`.

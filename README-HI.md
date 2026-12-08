# Code Agent — Android & iOS App (Hindi)

Ye project wahi Code Agent website hai (same screen, same commands, same look), jise **Capacitor** se Android aur iOS app mein wrap kiya gaya hai.
Cloudflare Worker wala system hata diya gaya hai. Ab app seedha aapke chune hue AI provider (NVIDIA, OpenRouter, Groq, OpenAI, Anthropic, Gemini, etc.) ko call karta hai.

## Kya badla hai

- **Cloudflare Worker hata diya** — `worker.js` delete, Settings se "Cloudflare Worker URL" field hata diya, aur `script.js` mein proxy wali branch hata di.
- **Service worker hata diya** — app ki files ab app ke andar hi bundle hoti hain (`www/` folder).
- **CapacitorHttp on** — `capacitor.config.json` mein. Isse app AI provider ko seedha native HTTP se call karta hai, to browser CORS error nahi aata.
- **Streaming fallback** — agar native bridge poora response ek saath de, to bhi reply sahi dikhta hai.
- **Naya app icon** — `icon-512.png` se Android aur iOS icons generate kiye gaye hain.

## Important: API key kahan rahegi

- API key sirf is device ke andar (localStorage) save hoti hai aur sirf chune hue provider ko bheji jaati hai.
- Ab koi server beech mein nahi hai, to key device par hi rahegi. Apne device ko lock rakhein aur sirf apni key use karein.
- Key koi bhi server ya GitHub par nahi jaati.

## Project structure

```
mobile/
├── www/                 ← web app (index.html, script.js, skills/ …) — yahi app ke andar jaata hai
├── capacitor.config.json
├── assets/              ← icon source files
├── android/             ← Android Studio project
├── ios/                 ← Xcode project (sirf Mac par build hoga)
├── package.json
└── README-HI.md
```

## Pehli baar setup (dono platforms ke liye)

1. Node.js 20+ install karein.
2. Is folder mein:
   ```
   npm install
   npx cap sync
   ```
3. Web mein badlav karna ho (jaise `www/script.js`), to har baar `npx cap sync` chalayein.

## Android APK banana

Requirements: Android Studio (ya JDK 21 + Android SDK).

- Option A (Android Studio): `npx cap open android` → Build → Build Bundle(s)/APK(s) → Build APK(s).
  APK `android/app/build/outputs/apk/debug/` mein banegi. Phone par install karne ke liye "Unknown sources" allow karein.
- Option B (terminal): `npm run build:android` (Android SDK aur `ANDROID_HOME` set hona chahiye).
- Play Store ke liye: Android Studio mein **Generate Signed App Bundle (.aab)** chunein. Google Play Console account ki zaroorat hogi (ek baar ki fee).

## iOS app banana

Requirements: **Mac**, Xcode, aur Apple Developer account (App Store / TestFlight ke liye).

1. `npm install` aur `npx cap sync ios` chalayein.
2. `npx cap open ios` se Xcode khulega.
3. Xcode mein: Signing & Capabilities → apni Team chunein. Bundle ID `com.bhim.codeagent` hai; agar wo pehle se kisi ke paas hai to change karein (`capacitor.config.json` mein `appId`).
4. Simulator ya iPhone par Run karein, ya Product → Archive karke App Store Connect / TestFlight par upload karein.

Note: iOS build sirf Mac par hota hai. Windows ya Linux par iOS app compile nahi hoga.

## Verify kiya gaya / nahi kiya gaya

- ✅ Web layer headless browser mein test kiya: app load hota hai, Worker field hata hai, direct provider call se streaming reply dikhta hai, aur non-streaming fallback parser sahi kaam karta hai.
- ❌ Android APK aur iOS app is environment mein build nahi kiye ja sake (Android SDK download aur Xcode yahan available nahi). Pehli build aapki machine par karni hogi; agar koi error aaye to mujhe error message bhejein.
- ❌ Real device par test abhi nahi hua.

## Known limitations

- **Stop button:** native bridge mein request beech mein cancel na ho paye, to reply poora aane tak chalta rahega. Ye Capacitor ke native fetch ki limitation hai.
- **Streaming:** native mode mein reply shayad ek saath dikhe, letter-by-letter nahi.
- **Project ZIP:** bade ZIP (100 MB tak) phone ki RAM par slow ho sakte hain. Chhote projects behtar chalenge.
- **Terminal, npm install, build, test:** ye app ke andar nahi chalte (pehle wale web version jaise). Iske liye alag sandbox service chahiye.
- **CORS:** kuch providers browser/app se direct calls block kar sakte hain. App mein CapacitorHttp on hone se zyadatar cases chalne chahiye. Agar koi provider fail ho, to dusra provider chunein.
- Web version (GitHub Pages) ab bina Worker ke chalega, lekin browser-based CORS ki wajah se kuch providers wahan kaam na karein. Native app zyada reliable hai.

## Naye capabilities (v12)

AI ab ye kaam app ke andar kar sakta hai (sab client-side, bina server ke):

- **Binary files banana** — ```` ```binary:images/logo.png ```` block mein base64 likhne par exact bytes save hote hain (ZIP download mein bhi jaate hain).
- **Internet se web pages padhna** — ```` ```web ```` block mein https URL (5 tak). HTTP/HTTPS hi allowed hai. Native app mein CapacitorHttp ki wajah se CORS ki dikkat nahi hoti.
- **JavaScript run karna** — ```` ```run:js ```` block Web Worker mein chalta hai: 5 second ki limit, aur API key/localStorage tak pahunch nahi hoti. Random numbers aur calculations isi se hote hain.
- **Current date aur time** — system prompt mein device ka time bheja jaata hai.

Shell commands ab `sandbox/` server ke zariye chalte hain (neeche dekhein).

## Sandbox server (shell commands)

`sandbox/` folder mein ek chhota server hai jo Docker container mein shell commands chalata hai: bash, git, python, npm, builds, local servers, psql/sqlite, aur Chromium (Playwright) browser testing ke liye.

1. `sandbox/` ko kisi bhi container host par deploy karein (`sandbox/README.md` dekhein). `SANDBOX_TOKEN` ek lamba random string ho.
2. App mein Settings → **Sandbox URL** aur **Sandbox token** bhareiN.
3. AI ab ```` ```shell ```` block mein commands de sakta hai; project files apne aap sandbox mein copy hoti hain. Sandbox mein bani file project mein laane ke liye AI ```` ```pull ```` block use karta hai.

Security: token hi login hai. Server ko HTTPS par chalayein. Sandbox ko host system se alag rakhein (Docker mein host folders ya Docker socket mount na karein).

## v14: lamba jawab aur screen

- Output limit 65536 tokens (`MAXTOK` in `www/script.js`). Asli limit provider/model ki maximum par depend karti hai.
- Jawab chalte waqt screen band nahi hoti (Screen Wake Lock). Screen lock hone par Android WebView stream rok deta hai, isliye jawab ke dauran screen on rakhein.

# Ethereal Dialpad (web, Android, iOS)

One TypeScript codebase for every platform. The browser build is the website, and
[Capacitor](https://capacitorjs.com) wraps the same build as the Android and iOS apps.
The Kotlin app in `../app` stays as it is until this version has caught up with it.

## Layout

- `src/audio/synth.worklet.ts`: the synth, ported from the Kotlin `dsp/` package (WtOsc, ExpEnv,
  Delay, Flange) into an AudioWorklet, plus one-shot "chime" voices.
- `src/audio/engine.ts`: the only code that talks to the audio system. Every sound goes through
  `audio.master`, so recording only needs that one node. To swap in a native audio engine
  later, replace this file and keep its interface.
- `src/pads/`: Flat, Draw, Swarm, Grid, and `starbirth/`. Every pad draws to the same full-screen
  canvas, so `canvas.captureStream()` can record any of them.
- `src/main.ts`: home, about, pad shell (top bar, settings sheet, touch handling).

## Develop

Requires Node 24 or newer (the Capacitor CLI enforces this).

```sh
npm install
npm run dev          # http://localhost:5173
npm run build        # type-check and build to dist/
```

## Native apps

```sh
npm run cap:sync     # build, then copy dist/ into android/ and ios/
npx cap open android # Android Studio
npx cap open ios     # Xcode (macOS only)
```

The Android app keeps the Play Store id `com.makalaster.ethereal_dialpad`, with versionCode 12
(the Kotlin app is at 11). It must be signed with the original upload key to ship as an update.
Signing is configured in Android Studio, not in this repo.

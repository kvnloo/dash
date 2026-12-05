# Android development build

## DeX Dash Pad (device acceptance pending)

The local `dash-dex` Expo module registers `DashDex` and a non-exported
`DashPadActivity`, using the application's existing ReactHost. The phone attaches only a React
surface; MainActivity retains ownership of the host lifecycle. The optional
native adapter requires both `EXPO_PUBLIC_DASH_TURBO=1` and `EXPO_PUBLIC_DASH_DEX=1`.
Expo Go and older APKs report unavailable. Commands reject activity-launch
failures instead of claiming attachment. Private Samsung confirmations without
a public desktop display ID cannot move MainActivity.

Detection prefers MainActivity's display (not the Pad's currentActivity), public
desk-mode displays, Samsung's category, guarded reflection, then Knox broadcasts.
Display, configuration and activity callbacks refresh `dexState`. Runtime
orientation unlock applies only to MainActivity on an external display and
restores the original orientation on return. app.json stays portrait.
`plugins/with-dex.js` applies the resize/config-change and keep-alive metadata;
the merged-manifest checker and APK class inclusion check require the results.

Explicit web developer simulation:
`window.__dashDex.simulate({mode: "dual", tv: {w: 1920, h: 1080}})` shows the
real Dash tree beside the Pad. In Samsung DeX, launch Dash on the TV desktop,
open a chat, and select Options → Annotate → Open Dash Pad. The activity opens
on the phone; one finger draws on the TV and two fingers zoom/pan the same
chat and its ink. This uses the existing Dash chat on the external display,
not screen capture, and native annotation keeps its Skia default.
Close Dash Pad closes the phone activity;
`simulate({mode: "off"})` restores the ordinary layout without remounting Dash
or starting another voice root. This is not native availability; web stays
unchanged until simulation is explicitly called. The army journey includes a
real chat send after exit.

O15 still requires green CI army evidence for the exact SHA before the native
build script runs. Shared-host, multi-resume,
display-density and One UI behavior remain unverified on devices. L2 overlays
are deferred until a failed, owner-authorized L1 spike; no overlay permission,
MediaProjection, Presentation or native mirror pump is included.

## DeX desk mode (#554)

Desk mode is the multi-pane dashboard Dash shows in Samsung DeX or any wide
window (`app/src/components/desk/`, decision in `app/src/lib/desk.ts`):
left rail (tablist, Ctrl+1..9), Chats column, the stack navigator as the
centre pane (Orchestra graph, or the open chat), and side panels for Needs
you, Hosts (live `/hosts/stats` plus 24 h `/hosts/utilization`), the k3s
phone queue (`/phones/queue`, read by the bridge from `DASH_PHONE_QUEUE_URL`),
workers, traces and the build chip. Columns resize by dragging their edge,
panels collapse from their header; both persist in AsyncStorage
(`dash.desk.v1`). Ctrl+K opens the quick switch; right-click on a chat row
opens the long-press menu. The phone layout is unchanged below the threshold.

Decision order: `?desk=on|off|auto` (web, per page load) > Settings "Desk
layout" > auto. Auto turns on at a root width >= 1100 dp, or >= 960 dp with
a desktop signal (DeX mode from `DashDex`, or a native mouse/touchpad).

Targets: the S25 Ultra (One UI 9, Android 17) is the primary DeX device, the
S22+ (One UI 8) second. One UI 9 has DeX, but built into the Samsung launcher
(`com.honeyspace.dexservice`, Wireless DeX tile, `dex_policy` service) on top
of Android desktop windowing; the standalone `desktopmode.uiservice` /
`desktoplauncher` packages are gone and `getSystemService("desktopmode")` is
absent on both phones (read-only adb, 2026-10-28). So detection
(`DexDetector.kt`, no Pad opt-in needed) works from the window/display side:
MainActivity on a non-default display, desk `uiMode` on external displays or
the activity, Samsung's display category, a freeform window smaller than its
display on a display >= 600 dp (desktop windowing), a public external
presentation display that is on, mouse/touchpad presence and `screenWidthDp`.
The Samsung paths (`semDesktopModeEnabled`, `desktopmode`, Knox broadcast) are
optional, guarded fallbacks. The freeform/external signals set `desktop` /
`desktopSource` only: they lower the desk threshold and never change `mode`,
so they cannot open the Pad or move a window. The Build panel shows the live
decision (`Desk <reason> · <width> wide · DeX signal <source>`).
`with-dex.js` adds `com.samsung.android.keepalive.density`,
`com.sec.android.support.multiwindow`, keyboard/navigation/screenSize
config changes and a freeform `<layout>` (default 1280x800 dp, min 360x480).
These native changes only reach a phone in a NEW APK (O15 receipt first);
JS-only desk mode works in the existing APK by width alone. Keyboard
shortcuts are web-only for now: React Native has no global hardware-key
hook, so native Ctrl+K / Ctrl+N need a key-event bridge in `DashDex`
(not built). Native desk mode is NOT TESTED on a device.

Dash's installed Android package is `app.dash.mobile`. Expo Go and web still run, but do not register Dash as a share destination or enable native notifications.

## Build on the laptop

Run from the repository root. Do not run installs, prebuild, Gradle or test suites on the Linux host.

```sh
$HOME/.local/bin/fleet-build --node mbp --android --cpus 2 --timeout 3600 \
  --fetch .native-receipts --out <receipt-directory> \
  -- bash scripts/fleet-native-android.sh
```

The output is `.native-receipts/dash-native-arm64.apk`. It is a debug-signed development-client APK for arm64 Android phones, not a Play Store release. It requires an available Metro server for its JavaScript. The script runs app typechecking, the app/bridge/shared unit suite, the existing mutation gate, native receiver tests, prebuild and Gradle. It also records the merged manifest and APK signature/checksum. Fleet's source snapshot has no Git metadata, so the script initializes an ephemeral Git inventory for the real-workspace inventory test.

`@kvnloo/aodl-views` remains pinned to the existing Git revision. A worker without private repository credentials can use a local mirror bundle containing that exact revision. Put the bundle at `.native-build-inputs/aodl.bundle` for the fleet transfer, but never commit it. The build script uses a job-scoped Git URL rewrite, not a global credential change.

## Is my dev client current?

Metro serves new JavaScript to old Android dev clients, but cannot install native code.
`react-native-webrtc` was added on 2026-10-22. A dev client installed
before that change can show `WebRTC could not load` on every live call.

On the connected S25/S22+, inspect **the installed APK**, not the Metro source.
Run from the Dash repository root (the first `pm path` entry is `base.apk`):

```sh
adb shell pm path app.dash.mobile
apk_on_phone=$(adb shell pm path app.dash.mobile | sed -n '1s/^package://p' | tr -d '\r')
apk_copy="$(mktemp -d)/dash-installed.apk"
adb pull "$apk_on_phone" "$apk_copy" &&
  bash scripts/build-native-android.sh --check-apk "$apk_copy"
```

`--check-apk` checks the existing dex for `WebRTCModule` and
`PeerConnectionFactory`, and checks for the **exact**
`lib/arm64-v8a/libjingle_peerconnection_so.so` path. It also checks the existing
required Dash classes; when the local `dash-audio-route` or `dash-stylus` Expo
module directory exists, their native class is required too. Any missing
component exits non-zero and names it. This is for Dash's single-APK arm64
dev build; an Android split-APK installation requires separate inspection.
Inspect-only mode runs no build, O15 release gate, dependency install or signing.

If it fails, obtain an O15-approved native rebuild and reinstall the dev
client; a Metro reload cannot repair an old APK. A pass proves packaged classes
and the native library, **not** live voice readiness or device operation.

Device smoke (requires the approved install, configured bridge, broker and
voice scope): run `adb logcat -c`, then in a separate terminal run:

```sh
adb logcat -s ReactNativeJS
```

In Dash on the phone, open an attached Hermes chat, tap Live voice, grant mic
permission, speak, confirm speaker playback, and stop the call. Inspect the
`[voice]` log lines for setup, teardown and errors, especially
`WebRTC could not load`. Do not treat this manual check as O15 army evidence.

## Keep turbo and QA live

After integrating in a separate worktree, install its app dependencies and serve that integrated source. Preserve the preview service's existing private environment; do not copy tokens into commands or URLs. The relevant native start command, from `app/`, is:

```sh
CI=false EXPO_PUBLIC_DASH_TURBO=1 \
  REACT_NATIVE_PACKAGER_HOSTNAME=<tailnet-ip> \
  bun x expo start --dev-client --host lan --port 8098
```

The existing debug/QA flags (`EXPO_PUBLIC_DEBUG`, `EXPO_PUBLIC_DEBUG_AUTONAV`, `EXPO_PUBLIC_DEBUG_SCENARIO`, `EXPO_PUBLIC_DEBUG_BANNER`) still work. Leave debug seeding off for normal dogfooding. `CI=false` is required for the interactive preview's reload/watch loop. CI build/export jobs use CI mode separately. The installed package has its own Android data sandbox, so it does not inherit Expo Go's pairing or saved chats. Pair it normally; never put credentials in the development-client URL.

Open the native development client, not Expo Go:

```sh
TAILNET_IP=$(tailscale ip -4)
adb -s <S25-serial> shell am start -W \
  -a android.intent.action.VIEW -p app.dash.mobile \
  -d "exp+dash://expo-development-client/?url=http%3A%2F%2F${TAILNET_IP}%3A8098"
```

The APK includes `expo-dev-client`, plus the `react-native-view-shot` native module. Existing bridge pairing and `:4747` are unchanged. No bridge token goes in the launch URL.

JavaScript/TypeScript and styling changes use Metro Fast Refresh. Native module, native dependency, app config/plugin, permission or manifest changes require another prebuild/APK installation. A Metro bundle resolving successfully does not prove native launch or Fast Refresh on the phone. The rollout owner must install, open the URL, verify a real edit appears, and inspect device/Metro errors before calling it live. Workers must not restart the protected stable/preview services or drive the daily phone.

### Live follow (what keeps the phone current)

Three Metro servers run on the dev host, each behind a tailnet-only relay: `:8212` the installed dev client's JavaScript, `:8213` **turbo** and `:8214` the release channel (`dash-channel`, currently `rc3-roadmap`).

- `:8213` follows `integ/rc3-roadmap-resume-20261027` (`TURBO_FOLLOW_REF`). `dash-turbo-follow.timer` runs `dash-channel follow` every 30 s: one `git ls-remote`, and only when the head moved it builds an immutable release, restarts Metro on it, compiles the Android bundle as a health gate and rolls back if that fails. A head that failed is not retried until the head moves. Install or remove with `scripts/turbo/install-groot.sh [--uninstall]`.
- `:8214` is rebuilt by `dash-channel nightly` (timer override: every 10 min) and re-served when the tracked branch moved.
- Every release writes `app/src/lib/build-info.json`; the bundle bakes it in (what the app runs) and `app.config.js` republishes it in the manifest (what Metro serves). The chip in the top-right shows `abc1234 · 3m old`, or `abc1234 → def5678` when the server moved on. Tap reloads (or hides when current); long-press offers Reload now, Switch Metro (turbo :8213 / channel :8214) and the auto-reload toggle. Auto-reload fires when you return to the app, or after 30 s without a touch with the keyboard closed, once per served build.
- Latency from a push to the new bundle on `:8213` is the 30 s tick plus a few seconds to build, restart and compile. Check what a Metro serves the way the phone fetches it: `scripts/turbo/verify-served.sh [--port 8213|8214]`.
- A phone that predates the chip needs one reload (or `DASH_CHANNEL_CONF_DIR=~/.config/dash-turbo-live dash-channel open <adb-serial>` while the phone is idle) to start auto-updating. `scripts/adb-tailscale.sh` explains why Wireless debugging needs `ADB_PORT`.

Before loading a newer build, the app checks the exact advertised launch asset again.
A build that stops serving HTTP 200 while an update waits is not reloaded.
After network and preference writes finish, the app persists drafts, including edits
made during those waits. It then checks the target and automatic-reload eligibility
again without another asynchronous wait. Resumed interaction cancels an idle reload.
Changing the launch asset URL requires a new health check, even for the same SHA.

`verify-served.sh` requires the expected SHA in both the Expo manifest and the
downloaded launch bundle. A matching release directory does not establish identity.
Missing or mismatched identity fails the check, including older bundles without
baked build metadata.

Channel switches, promotions, explicit rollbacks and automatic re-serving require
a green, complete O15 army receipt for the target commit before release state
changes. `--force` only bypasses the native fingerprint check, never O15 approval.
The former receipt opt-out is no longer used. A missing receipt holds the update;
copy the genuine army receipt and report into the configured receipt store.

Native baselines use `v4:` and include `app.config.js`/`app.config.ts`, installed
native package versions, local native sources and config plugins. Older baseline
versions do not establish this compatibility. After a verified native build and
installation, record the baseline for that installed release with
`dash-channel baseline <channel>`. Do not reset a baseline merely to clear a
mismatch. Chat-only JavaScript, module documentation and generated native caches
do not require a new native baseline.

## Notifications

Settings has an explicit Enable notifications action. It creates a silent, private-lockscreen channel before asking Android for permission. Denied permissions offer the Android settings route; Dash does not repeatedly prompt on launch. Disabling clears existing Dash notifications.

New reply completion, reply errors, and approval/clarification transitions can post generic notifications while Dash is backgrounded and its JavaScript/WebSocket remain alive. Message text, chat titles and error details are not placed in notification previews. Foreground alerts are suppressed, including the scheduling/presentation race. Initial restored history and initial approval snapshots do not generate notification storms.

Chat notifications carry only `dash://chat/<encoded-local-chat-id>`. Tap handling validates the route, waits for hydration/navigation, and opens that chat. Deleted chats fall back to the chat list. Approval notifications open Approvals. No notification executes an action.

**Limit:** there is no FCM configuration, push token registration, remote push sender or Android foreground service in this change. Android may suspend the socket/JavaScript in the background. No notification delivery is promised after suspension, process death, force-stop or reboot. Reliable killed-app delivery needs a separately authorized push service and credentials. Do not claim it was verified from a local notification test.

## Incoming shares

Expo SDK 57 `expo-sharing` registers `ACTION_SEND` and `ACTION_SEND_MULTIPLE` with `*/*`. Its native activity listener stores cold/warm intents and emits the `dash://expo-sharing` callback. The local Expo module consumes that stored intent because the SDK's simple parser does not preserve mixed text/file shares or files typed `text/plain`.

The module reads `EXTRA_TEXT`, `EXTRA_STREAM` and ClipData. It accepts granted `content://` files, copies them to private app cache before use, and never resolves shared web URLs or fetches URL metadata. It does not ask for broad storage permissions or persist source URI grants.

Limits are eight files, 25 MiB per file, 50 MiB per share, 60,000 text characters, a 200 MiB share-cache quota and three pending previews. Copying enforces actual streamed byte counts even when metadata is absent or incorrect. Unsafe file URIs, expired grants, empty files, over-limit and incomplete reads produce preview errors; partial cache files are deleted. File names are sanitized. Orphan cache directories expire after 24 hours on the next receive. Cancel deletes that preview's cache directory.

The preview displays text, names, MIME types, sizes and errors, then offers a destination chat. **Add to draft does not upload or send.** Shared file chips show “On this phone · not uploaded”. The user must separately choose Upload shared files and confirm the destination computer. That uses the existing attachment upload path. Sending the resulting message is another explicit action. Pending local files block Send. Text-only shares are prefilled, never sent automatically. File-bearing sends leave live-surface mode rather than dropping attachments.

## Rollout acceptance

The parent/integration owner should verify on the installed package:

- Open the native development-client URL against the intended integrated preview, then prove Fast Refresh with a visible JS-only edit and undo it.
- Enable/deny/re-enable notifications and check Android settings/channel behavior.
- Complete a real connected reply in the background, tap its notification, and confirm the correct chat opens. Repeat while foregrounded and confirm no duplicate alert.
- Trigger a real approval/clarification and reply error. Inspect generic previews and routing.
- Share a URL, a text/plain file, an arbitrary binary file, multiple files, and a mixed caption/files share from real source apps. Check cold and warm launches, preview errors, cancel cleanup, chat choice, and no upload before explicit confirmation.
- Verify the existing voice, turbo and QA screens from the integrated source. Native imports added later need an APK rebuild.

Native tests use Robolectric and an actual ContentProvider/file descriptor for the receive/copy path. They are not evidence of real source-app grant lifetime, phone UI, OS permission dialogs or killed-app push delivery.

## Native continuous voice (separate reviewed rollout)

The Voice route no longer launches Lawnchair. `ContinuousVoiceRoot` owns a native
`react-native-webrtc` call outside the navigator and annotation overlay. The composer
Live voice tap starts it; navigation does not unmount it. Mute clears pending input;
Stop closes tracks/peer before best-effort broker cancellation/end. Leaving Dash for
the Android background stops the mic. There is no microphone foreground service,
background-capture promise, platform-TTS fallback, or Expo Go/web implementation.

On Android, dictation and live voice now check or request `RECORD_AUDIO` before acquiring the microphone or preparing the recorder. A live call survives leaving the app: `modules/dash-call` runs a foreground service of type `microphone` (ongoing notification with Mute and Hang up, partial wakelock) from the moment a call starts until it ends, so Home, another app or a locked screen no longer stop the mic. Android only allows starting a microphone service from the foreground, so a call still cannot be *started* from the background. Only the orb animation pauses off-screen. Network changes use the broker's existing 20 s handoff window. Device acceptance: start a call, press Home, lock the screen, talk for 10+ minutes, then hang up from the notification; the broker trace must show no `transport_closed` before the hangup. Denying notification permission hides the notification but keeps the service. A web army pass cannot verify this.

The bridge's `/voice/bootstrap` is online identity-authenticated metadata for an
exact known attached Hermes profile/session. Voice is enabled unless
`DASH_NATIVE_VOICE=0`; the endpoint rejects browser Origin headers and legacy
bearers. It accepts raw profile IDs, `hermes:<profile>`, or the roster ID
`hermes:session:<profile>:<session>`, echoes the submitted `profile`, and
returns `canonicalProfile` for the broker's Hermes target.
It does not mint a bearer or turn `dash:chat` into voice permission. The app
separately mints an in-memory access token with `aud=z0live`, exactly
`z0live:voice`, from its existing device-bound SecureStore enrollment.
An absent grant fails closed.
The parent must review an explicit additional voice grant for the S25's native Dash
credential; it is independently removable with `z0bridge revoke CRED --scope z0live:voice`.
No Lawnchair token or owner bearer belongs in Dash. No grants are applied by builds.

The bootstrap returns `broker` (override with `DASH_Z0LIVE_BROKER`; default
`https://<host>.<tailnet>.ts.net:8791`). The app validates it with `new URL()` and
permits only an HTTPS `.ts.net` hostname with an explicit port and no credentials,
path, query or fragment. All `/v1/*` calls use that origin. Only web tester-army
builds with `EXPO_PUBLIC_DASH_VOICE_FAKE=1` also allow
`http://127.0.0.1:<port>` and route `provider:answer` to
`<broker>/v1/fake/answer`; normal builds use OpenAI's fixed SDP endpoint.
The broker receives the resolved `canonicalProfile`; typed-turn comparison
keeps the original conversation agent ID.

**Still blocked outside Dash:** the deployed broker rejects Dash identity tokens
and the S25 Dash credential lacks `z0live:voice`. The host must deploy the
reviewed broker identity/introspection change and the owner must grant the
scope before physical calls can work. Bootstrap army evidence is not broker
deployment or native mic/playback acceptance.

The matching isolated z0live change requires `Z0LIVE_IDENTITY=1`, loopback identity
URL `http://127.0.0.1:4789`, and `Z0LIVE_IDENTITY_CREDENTIAL_FILE` pointing to a 0600
local `z0bridge:introspect` enrollment (not the owner token). It introspects every
request and binds ownership to device plus credential, preserving identity across
short-lived-token refresh. Voice enrollment cannot call gesture/admin endpoints.
The server stores the exact attached target outside mutable app-state metadata;
attached relay cannot override it or fall back to the most-recent session. A causal
reply is read from the submitted gateway admission's `prompt.receipt`, not inferred
from later session activity. Luna's explicit configured model/provider must remain
unchanged; native media uses gpt-realtime/Marin without a transport/model fallback.

While annotating, spoken intent stays with the draft until image+strokes upload and
submission to the same attached conversation. A second recorder is disabled. The
draft is retained on disconnect/unconfirmed delivery; retry observes the original
turn rather than creating a duplicate. A local pre-submit "queued" label is not an
acknowledgement. Only a started/final receipt clears the draft. The final reply is
queued into the same realtime peer at a silent turn boundary. Process-kill recovery
of the annotation drawing is not implemented by this change.

Rollout order: review/grant voice scope; deploy the tested isolated broker change and
its introspection config with an idle-checked restart; enable/deploy bridge bootstrap;
prepare the owned Metro dependency overlay; install the verified fresh APK under the
phone-install lock; then test OS permission, duplex physical mic/playback, S Pen with
current-screen capture, navigation, barge-in/noise, network loss, mute/stop and Android
background teardown. Workers stop before shared service restarts and owner phone UI.
Unit tests, browser synthetic media and signed APK compilation do not certify those
physical checks. The task's REPORT.md is the authority for actual tested SHAs/artifacts.

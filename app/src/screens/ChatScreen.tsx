import { chatPosts } from "../store/chat-posts";
import { conversationKey } from "../lib/chat-index";
import { useWallpaperGlass } from "../components/WallpaperTheme";
import { useIsFocused } from "@react-navigation/native";
import { useThemedSurface } from "../lib/theme-mode";
import { useContextView } from "../components/ContextCard";
import { DETAIL_MODES } from "../lib/reply-details";
import { mergeOlderHistory } from "../lib/live-sessions";
import { replyObservationKey } from "../lib/next-action";
import { useHandedness } from "../lib/useHandedness";
import { BlurTargetView } from "expo-blur";
import { Canvas } from "../components/Canvas";
import { openChat, setThinkingSummaries, setConversationModel } from "../store/app";
import { useComposerStreamRate } from "../hooks/useComposerStreamRate";
import { useHostModelRoles } from "../hooks/useHostModelRoles";
import { modelChoices, sessionRoutes } from "../lib/chat-routes";
import { chatIndexStore, DEFAULT_QUERY, summaryByKey } from "../store/chat-index-store";
import { ScreenHeader } from "../components/ScreenHeader";
import { FlashList, type FlashListRef, type ViewToken } from "@shopify/flash-list";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, Platform, StyleSheet, Text, View, Pressable } from "react-native";
import { usePaneDimensions } from "../lib/pane-size";
import Animated from "react-native-reanimated";
import { Feather } from "@expo/vector-icons";
import { ComposerActionMenu, type ComposerMenuRow } from "../components/ComposerActionMenu";
import { OrbActivity } from "../components/OrbMotion";
import { WindowDock, WindowPill, useDisplayCutout, useWindowMorph } from "../components/ChatWindow";
import { backTarget, hostIdentity, pillGeometry, pillPrimary, pillReserve, pillStatus, surfaceValue, type IdentityInput } from "../lib/chat-window";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Composer } from "../components/Composer";
import { EphemeralPinDock, EphemeralPins } from "../components/genui/EphemeralPins";
import { composerPlaceholder } from "./composer-placeholder";
import { sessionViewerLabel } from "./session-viewer-label";
import { KeyboardDock, KeyboardInsetView } from "../components/KeyboardDock";
import { ConnectionPill } from "../components/ConnectionPill";
import { HarnessPicker } from "../components/HarnessPicker";
import { AppNav } from "../components/AppNav";
import { MessageRow } from "../components/MessageRow";
import { SkeletonRow } from "../components/SkeletonRow";
import { useHistoryPages } from "../hooks/useHistoryPages";
import { fetchFullText, listUnlisted } from "../store/history-pages";
import { LiveSurface } from "../components/LiveSurface";
import { PressScale } from "../components/PressScale";
import { isDebugActive } from "../debug/expose";
import { debugUi } from "../debug/ui-store";
import { haptic } from "../haptics";
import { canSteer, type SendMode } from "../lib/composer-mode";
import type { ChatAttachment, ChatSummary } from "../../../shared/protocol";
import type { AssistantMessage, Message } from "../model";
import type { ScreenProps } from "../navigation";
import { bridge, openLiveSurface, permissionRequests, sendChat, sendLiveTurn } from "../net/bridge";
import { PermissionCard } from "../components/PermissionCard";
import { EMPTY_LIVE, liveOf, liveStore, setLiveOpen } from "../store/live";
import { markConversationReplySeen } from "../store/next-action-preferences";
import {
  applyTurnEvent,
  beginTurn,
  conversationBusy,
  conversationTargetError,
  createConversation,
  parkUnsentTurn,
  flushPendingSends,
  releaseViewOnly,
  replaceMessageText,
  takeQueuedForSteer,
  changeQueuePreview,
  saveQueuePreview,
  setQueueWaiting,
  saveSettings,
  setActive,
  setDetailMode,
  stopConversation,
  store,
} from "../store/app";
import { onTurnSettled } from "../store/queue";
import { queuedParts } from "../lib/pending-queue";
import { QueuedStack } from "../components/QueuedStack";
import { colors, glass, radius, space, type } from "../theme";
import { useLiveThinking } from "../lib/live-thinking";
import { useContinuousVoice, useDeviceInsets, useLiveVoiceAction, voiceWindowOpen } from "../components/ContinuousVoiceRoot";
import { VoiceCaptionStrip, VoiceCaptionsToggle } from "../components/VoiceCaptionStrip";
import { sendVoiceAnnotation } from "../lib/voice-annotation";
import { useSessionActivity } from "../lib/session-activity";
import { screenBack } from "../lib/screen-back";
import { AgentOrb } from "../components/AgentOrb";
import { openCouncil } from "../store/council";
import { focusVoiceOrbOverlay } from "../components/VoiceOrbOverlay";
import { useSessionWorkers, WorkersStrip } from "../components/WorkersStrip";
import { approvals, actionable } from "../store/approvals";
import { PromptRail } from "../components/PromptRail";
import { followsLatest, promptOffset } from "../lib/prompt-navigation";
import { railTurns, type RailTurn } from "../lib/rail-turns";
import { enterAnnotation, registerSink } from "../store/annotate";
import { setPillMode } from "../store/ephemeral-mode";
import { sharedDrafts, consumeSharedDraft } from "../store/shared-drafts";

const EMPTY: Message[] = [];
/** A scroll this soon after the owner's own input is theirs (web smooth wheel scrolling runs on after the event). */
const USER_SCROLL_MS = 1000;
/** How long a rail jump keeps re-aiming at its prompt while the rows it passed over are measured. */
const JUMP_SETTLE_MS = 3000;
const REPLY_VIEWABILITY = { viewAreaCoveragePercentThreshold: 10, minimumViewTime: 0 };

function keyExtractor(item: Message): string {
  return item.id;
}

function getItemType(item: Message): string {
  return item.role;
}

export function ChatScreen({ navigation, route }: ScreenProps<"Chat">) {
  const thumb = useHandedness();
  const composerDraft = route.params?.draft;
  const insets = useSafeAreaInsets();
  // The window owns the full screen: its pill hugs the real status band (device insets), not the voice bar band.
  const deviceTop = useDeviceInsets().top;
  const blurTarget = useRef<View>(null);
  const listRef = useRef<FlashListRef<Message>>(null);
  const followRef = useRef(true);
  const dragging = useRef(false);
  const previousOffset = useRef(0);
  /** The furthest the transcript can scroll, as of its last scroll event. */
  const scrollMax = useRef(Number.POSITIVE_INFINITY);
  // Web: when the owner last scrolled the transcript themselves (wheel, touch, pointer, keys). Web has no
  // onScrollBeginDrag, and the list also scrolls itself while it measures rows (startRenderingFromBottom)
  // and when a page lands; those scrolls must not detach following, or a chat opens away from its latest
  // message on a slow device.
  const userScrollAt = useRef(Number.NEGATIVE_INFINITY);
  const [following, setFollowing] = useState(true);
  const setFollow = useCallback((next: boolean) => {
    followRef.current = next;
    setFollowing(next);
    // Resuming Latest invalidates older input; it must not own the list's settling scroll.
    if (next) userScrollAt.current = Number.NEGATIVE_INFINITY;
  }, []);
  // A ref callback (React 19 cleanup), so a remounted viewport (live surface closed) listens again.
  const viewportRef = useCallback((node: View | null) => {
    const element: unknown = node;
    if (Platform.OS !== "web" || typeof HTMLElement === "undefined" || !(element instanceof HTMLElement)) return;
    const mark = (event: Event) => {
      // Only scrolling keys count; control clicks, text editing, and idle mouse motion do not.
      const target = event.target instanceof Element ? event.target : null;
      if (event instanceof KeyboardEvent && (
        !["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key) ||
        event.altKey || event.ctrlKey || event.metaKey ||
        target?.closest('input, textarea, [contenteditable="true"]') ||
        (event.key === " " && target?.closest('button, [role="button"], [role="switch"], [role="tab"]'))
      )) return;
      if (event.type === "pointermove" && event instanceof PointerEvent && event.buttons === 0) return;
      if ((event.type === "pointerdown" || event.type === "touchstart") && target?.closest('button, a, [role="button"], [role="link"], [role="switch"], [role="tab"]')) return;
      userScrollAt.current = Date.now();
      // A genuine upward wheel should beat the next streamed chunk, including over links/buttons.
      if (event instanceof WheelEvent && event.deltaY < 0 && Math.abs(event.deltaY) > Math.abs(event.deltaX)
        && followRef.current && previousOffset.current > 1 && scrollMax.current > 1) setFollow(false);
    };
    const events = ["wheel", "touchstart", "touchmove", "pointerdown", "pointermove", "keydown"];
    for (const type of events) element.addEventListener(type, mark, { capture: true, passive: true });
    return () => { for (const type of events) element.removeEventListener(type, mark, { capture: true }); };
  }, [setFollow]);
  const focused = useIsFocused();
  const wallpaper = useWallpaperGlass();
  // Blueprint keeps a painted card in a floating chat; system wallpaper glass stays transparent.
  const themedFullscreen = useThemedSurface();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [viewedMessageIds, setViewedMessageIds] = useState<ReadonlySet<string>>(() => new Set());
  const onViewableMessages = useCallback(({ viewableItems }: { viewableItems: ViewToken<Message>[] }) => {
    const ids = new Set(viewableItems.filter(item => item.isViewable).map(item => item.item.id));
    setViewedMessageIds(current => current.size === ids.size && [...ids].every(id => current.has(id)) ? current : ids);
  }, []);
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => setAppActive(state === "active"));
    return () => listener.remove();
  }, []);
  const scrollToNewest = useCallback(() => {
    if (followRef.current) requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
  }, []);
  const debugPicker = debugUi.use((s) => s.chatHarnessPickerOpen);
  const debugAttachments = debugUi.use((s) => s.chatComposerAttachments);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerVisible = debugPicker ?? pickerOpen;
  const setPickerVisible = useCallback((open: boolean) => {
    setPickerOpen(open);
    if (isDebugActive()) debugUi.set((s) => ({ ...s, chatHarnessPickerOpen: open }));
  }, []);

  const approvalCount = approvals.use(s => s.items.filter(actionable).length);
  const approvalDryRun = approvals.use(s => s.dryRun);
  const settings = store.use((s) => s.settings);
  const connection = store.use((s) => s.connection);
  const conversation = store.use((s) => s.conversations.find((c) => c.id === s.activeId));
  const sharedDraft = sharedDrafts.use(s => conversation ? s[conversation.id] : undefined);
  const messages = conversation?.messages ?? EMPTY;
  // Older pages (scrolled up) live in memory beside the conversation's own newest window.
  const history = useHistoryPages(conversation);
  const older = history.older;
  const posts = chatPosts.use(items => items);
  const visibleMessages = useMemo(() => {
    const queued = new Set(conversation ? queuedParts(conversation).flatMap(part => [part.user.id, part.assistant.id]) : []);
    const current = messages.filter(message => !queued.has(message.id));
    const transcript = older.length ? mergeOlderHistory(current, older) : current;
    if (!conversation?.endpointAddress || conversation.endpointAddress !== settings?.address) return transcript;
    const key = conversationKey(conversation);
    const targeted = posts.filter(post => post.endpoint === conversation.endpointAddress && post.chat === key);
    if (!targeted.length) return transcript;
    const display = [...transcript];
    // Insert against the visible timeline, without reordering existing native rows.
    for (const post of targeted) {
      const after = display.findLastIndex(row => row.at <= post.postedAt);
      const id = "chat-post:" + post.id;
      display.splice(after + 1, 0, { id, turnId: id, seq: 0, at: post.postedAt, role: "assistant", state: "done", text: post.body, agentPost: true });
    }
    return display;
  }, [messages, conversation, older, posts, settings?.address]);
  const visibleRows = useRef(visibleMessages);
  useLayoutEffect(() => { visibleRows.current = visibleMessages; }, [visibleMessages]);
  // A view-only chat is transient: closing it drops it from the phone.
  const viewOnlyId = conversation?.viewOnly ? conversation.id : undefined;
  useEffect(() => () => { if (viewOnlyId) releaseViewOnly(viewOnlyId); }, [viewOnlyId]);
  const showFull = useCallback((messageId: string) => {
    if (!conversation) return;
    const target = conversation;
    void fetchFullText(target, messageId).then(text => { if (text !== undefined) replaceMessageText(target.id, messageId, text); });
  }, [conversation]);
  // The prompt rail stands for the whole chat: its prompts come from the rows the list shows and from the
  // older rows paged in behind them for the rail alone (`unlisted`). Those are not list rows (rows added above
  // a reader who has scrolled up move what they are reading); they join the list when the reader scrolls to
  // the top, or when they jump to one of their prompts.
  const railOnly = useMemo(() => {
    if (!history.unlisted.length) return history.unlisted;
    // The chat's own window can grow over rows that were paged in meanwhile: a row is on the rail once.
    const listed = new Set(visibleMessages.map(message => message.id));
    return history.unlisted.filter(message => !listed.has(message.id));
  }, [history.unlisted, visibleMessages]);
  const railMessages = useMemo(() => mergeOlderHistory(visibleMessages, railOnly), [railOnly, visibleMessages]);
  const anchors = useMemo(() => railTurns(railMessages), [railMessages]);
  useEffect(() => { setFollow(true); }, [conversation?.id, setFollow]);
  const jumpedTo = useRef<string | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(settleTimer.current), []);
  const scrollToPrompt = useCallback((anchor: RailTurn): boolean => {
    clearTimeout(settleTimer.current);
    const index = visibleRows.current.findIndex(message => message.id === anchor.id);
    if (index < 0) return false;
    const at = { ...anchor, index };
    const offset = promptOffset([at], 0, index => listRef.current?.getLayout(index));
    if (offset !== null) listRef.current?.scrollToOffset({ offset, animated: false });
    else void listRef.current?.scrollToIndex({ index: at.index, animated: false, viewPosition: 0 });
    // The rows between were placed by estimate: as they are measured the prompt moves away from where the
    // jump aimed. Re-aim at it until it holds still, unless the owner scrolls or resumes following meanwhile.
    const startedAt = Date.now();
    let still = 0;
    const settle = () => {
      if (followRef.current || dragging.current || userScrollAt.current > startedAt || Date.now() - startedAt > JUMP_SETTLE_MS) return;
      const index = visibleRows.current.findIndex(message => message.id === anchor.id);
      if (index < 0) return;
      const layout = listRef.current?.getLayout(index);
      if (layout) {
        const target = Math.max(0, Math.min(layout.y, scrollMax.current));
        if (Math.abs(target - previousOffset.current) > 4) {
          still = 0;
          listRef.current?.scrollToOffset({ offset: target, animated: false });
        } else if (++still >= 3) return;
      }
      settleTimer.current = setTimeout(settle, 100);
    };
    settleTimer.current = setTimeout(settle, 100);
    return true;
  }, []);
  const jumpPrompt = useCallback((prompt: number) => {
    const anchor = anchors[prompt];
    if (!anchor || !conversation) return;
    dragging.current = false;
    setFollow(false);
    if (scrollToPrompt(anchor)) return;
    // This source id is still rail-only: list it and the intervening source rows first.
    jumpedTo.current = anchor.id;
    listUnlisted(conversation.id, anchor.id);
  }, [anchors, conversation, scrollToPrompt, setFollow]);
  useEffect(() => {
    const id = jumpedTo.current;
    if (!id) return;
    const anchor = anchors.find(a => a.id === id);
    if (!anchor) { jumpedTo.current = null; return; }
    if (!visibleMessages.some(message => message.id === id)) return;
    // The rows just listed are laid out on the next frame.
    const timer = setTimeout(() => {
      if (jumpedTo.current !== id) return;
      jumpedTo.current = null;
      scrollToPrompt(anchor);
    }, 50);
    return () => clearTimeout(timer);
  }, [anchors, visibleMessages, scrollToPrompt]);
  const harnessId = conversation?.harness ?? settings?.harness ?? "omp";
  const harness = connection.harnesses.find((h) => h.id === harnessId);
  const harnessName = harness?.name ?? harnessId;
  const online = connection.status === "online" && (!conversation || conversation.endpointAddress === settings?.address);
  const targetError = conversation ? conversationTargetError(conversation) : undefined;
  const live = liveStore.use((all) => (conversation ? all[conversation.id] ?? EMPTY_LIVE : EMPTY_LIVE));
  const liveOn = harnessId === "hermes" && live.open;
  useEffect(() => { if (sharedDraft && conversation) setLiveOpen(conversation.id, false); }, [sharedDraft, conversation?.id]);

  const selectLive = useCallback((next: boolean) => {
    if (!next && !conversation) return;
    const active = conversation ?? createConversation("hermes");
    if (liveOf(active.id).open === next) return;
    haptic.select();
    setLiveOpen(active.id, next);
    if (next && liveOf(active.id).status !== "ready") openLiveSurface(active.id, { profileId: active.profileId, sessionId: active.sessionId });
  }, [conversation]);

  const onLiveSend = useCallback((text: string) => {
    if (conversation) { haptic.tap(); sendLiveTurn(conversation.id, text); }
  }, [conversation]);

  const { thinking, caption, external: hostActivity, observed, streamingMessage } = useLiveThinking(conversation);
  // The in-flight reply already owns the working indicator. A separately
  // observed terminal phase never gets a second transcript row beside it.
  const hasInlineWorking = streamingMessage && streamingMessage.delivery !== "queued" && streamingMessage.delivery !== "steered";
  const external = hasInlineWorking ? undefined : hostActivity;
  useSessionActivity(settings, online && harnessId === "hermes" && !streamingMessage, conversation?.profileId, conversation?.sessionId, conversation?.targetHostId);
  const workers = useSessionWorkers(settings, online && harnessId === "hermes", conversation?.profileId, conversation?.sessionId);
  const [chatOptions, setChatOptions] = useState(false);
  const context = useContextView(settings, online && (!conversation?.targetHostId || connection.hosts.some(host => host.self && host.id === conversation.targetHostId)), harnessId, conversation?.profileId, conversation?.sessionId, thinking.phase !== "idle");
  const latestAssistant = [...messages].reverse().find((message): message is AssistantMessage => message.role === "assistant");
  const { rateLabel, rateRecent } = useComposerStreamRate(latestAssistant?.turnId, latestAssistant?.state === "streaming");
  const permissionRecords = permissionRequests.state.use(s => s.records);
  // Open requests, plus the settled ones of the latest turn so the owner sees the host's outcome.
  const permissionCards = conversation ? Object.values(permissionRecords).filter(record => record.conversationId === conversation.id &&
    (record.phase === "pending" || record.phase === "deciding" || record.turnId === latestAssistant?.turnId)) : [];
  const voice = useContinuousVoice();
  const voiceActive = !["idle", "error"].includes(voice.state.phase);
  // A running call stays put: the mic focuses its hero orb instead of doing nothing.
  const { call: voiceCall, live: onVoice } = useLiveVoiceAction();

  const latestCompletedAssistant = messages.findLast((message): message is AssistantMessage => message.role === "assistant" && message.state === "done");
  useEffect(() => {
    if (
      !focused ||
      !appActive ||
      !latestCompletedAssistant ||
      !viewedMessageIds.has(latestCompletedAssistant.id) ||
      !following ||
      liveOn ||
      !conversation ||
      !settings?.chatIndexScope ||
      conversation.endpointAddress !== settings.address
    ) return;
    markConversationReplySeen(settings.chatIndexScope, conversation.id, replyObservationKey(latestCompletedAssistant));
  }, [appActive, conversation, focused, following, latestCompletedAssistant, liveOn, settings, viewedMessageIds]);
  const sendTurn = useCallback(
    (text: string, attachments: ChatAttachment[], active = conversation ?? createConversation(harnessId), mode: SendMode = "queue") => {
      const { turnId } = beginTurn(active.id, text, { attachments, mode });
      haptic.tap();
      const current = store.get().conversations.find((c) => c.id === active.id) ?? active;
      const ok = sendChat({
        turnId,
        harness: current.harness,
        mode,
        text,
        sessionId: current.sessionId,
        cwd: current.cwd,
        attachments,
      });
      if (!ok) {
        if (mode === "steer") applyTurnEvent({ type: "error", id: turnId, seq: 1, message: "Offline: steer was not sent. It will not be retried automatically." });
        else parkUnsentTurn(turnId);
      }
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    },
    [conversation, harnessId],
  );

  const flushQueue = useCallback(
    (_conversationId: string) => { if (online) flushPendingSends(sendChat); },
    [online],
  );

  const onSend = useCallback(
    (text: string, attachments: ChatAttachment[], mode: SendMode = "queue") => {
      dragging.current = false;
      setFollow(true);
      const active = conversation ?? createConversation(harnessId);
      if (mode === "steer") { sendTurn(text, attachments, active, "steer"); return; }
      if (conversationBusy(active.id) || thinking.phase !== "idle") {
        if (!streamingMessage && thinking.phase !== "idle") setQueueWaiting(active.id, true);
        beginTurn(active.id, text, { pending: true, attachments });
        haptic.tap();
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
        return;
      }
      sendTurn(text, attachments, active);
    },
    [conversation, harnessId, sendTurn, setFollow, thinking.phase, streamingMessage],
  );

  // Annotation mode sends into this chat: steer a running Hermes turn, else send/queue.
  const steerableRef = useRef(false);
  steerableRef.current = canSteer(harnessId, conversation?.sessionId, thinking.phase, liveOn);
  useEffect(() => {
    if (!conversation) return;
    return registerSink({ label: `Sending to ${conversation.title || harnessName}`, conversationId: conversation.id, steerable: () => steerableRef.current, send: (text, attachments, mode) => {
      if (liveOn) setLiveOpen(conversation.id, false);
      return sendVoiceAnnotation(conversation, text, attachments, () => {}, mode);
    } });
  }, [conversation, harnessName, liveOn]);

  useEffect(() => {
    if (!conversation) return;
    return onTurnSettled((id) => {
      if (id === conversation.id) flushQueue(id);
    });
  }, [conversation?.id, flushQueue]);

  useEffect(() => {
    if (conversation && !streamingMessage && queuedParts(conversation).length > 0) flushQueue(conversation.id);
  }, [conversation?.id, streamingMessage, flushQueue]);

  useEffect(() => {
    if (online && conversation && queuedParts(conversation).length > 0) flushQueue(conversation.id);
  }, [online, conversation?.id, flushQueue]);

  useEffect(() => {
    if (online && conversation?.queueWaitForIdle && observed?.observed && observed.phase === "idle") {
      setQueueWaiting(conversation.id, false);
      flushQueue(conversation.id);
    }
  }, [online, conversation?.id, conversation?.queueWaitForIdle, observed?.observed, observed?.phase, flushQueue]);

  const onStop = useCallback(() => {
    if (conversation) stopConversation(conversation.id, (id) => { bridge.send({ type: "cancel", id }); });
  }, [conversation]);

  const onSelectHarness = useCallback(
    (id: string) => {
      if (!settings) return;
      haptic.select();
      saveSettings({ ...settings, harness: id });
      // Sessions are harness-specific, so switching mid-conversation starts a fresh chat.
      if (conversation && conversation.harness !== id) {
        setActive(null);
        // The route draft seeded the chat it was opened for. Without this the fresh composer
        // re-seeds from it, so a draft the owner already cleared came back (e2e B4).
        if (route.params?.draft !== undefined) navigation.setParams({ draft: undefined });
      }
    },
    [settings, conversation, navigation, route.params?.draft],
  );

  // Window presentation: opened from the Chats list over the retained workspace.
  const windowOrigin = route.params?.window;
  const windowed = windowOrigin !== undefined;
  const themedSurface = windowed ? undefined : themedFullscreen;
  const morph = useWindowMorph(windowOrigin, windowed);
  const { width: windowWidth, height: windowHeight } = usePaneDimensions();
  const [navOpen, setNavOpen] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Native DisplayCutout rect when the APK provides it; null (web, Expo Go, older APK, no cut-out) keeps the safe-area pill.
  const cutout = useDisplayCutout(windowWidth, windowHeight, deviceTop);
  const pill = useMemo(() => pillGeometry({ insetTop: deviceTop, width: windowWidth, cutout }), [deviceTop, windowWidth, cutout]);
  // While this window is open its dock row is the single voice Mute/End home; the app-wide bar steps aside
  // (the root call is untouched: no stop, no remount).
  useEffect(() => {
    if (!windowed) return;
    voiceWindowOpen.set(true);
    return () => voiceWindowOpen.set(false);
  }, [windowed]);
  const closeWindow = useCallback(() => {
    // Presentation only: no cancel, stop, voice end or conversation change happens here.
    morph.close(() => screenBack(navigation));
  }, [morph, navigation]);
  const layers = useRef({ menuOpen, treeOpen, navOpen });
  layers.current = { menuOpen, treeOpen, navOpen };
  useEffect(() => {
    if (!windowed) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      switch (backTarget(layers.current)) {
        case "menu": setMenuOpen(false); break;
        case "tree": setTreeOpen(false); break;
        case "nav": setNavOpen(false); break;
        case "window": closeWindow(); break;
      }
      return true;
    });
    return () => sub.remove();
  }, [windowed, closeWindow]);
  const selfHost = connection.hosts.find(host => host.self);
  // Authoritative per-session model/provider/lineage: the host's existing authenticated context
  // reading (Hermes state.db), bound to this exact session. Debug fixture is synthetic, web-only.
  const hostFixture = debugUi.use(s => s.hostSessionFixture ?? null);
  const hostReading = hostFixture ?? context.snapshot;
  const [observedAt, setObservedAt] = useState<number>();
  useEffect(() => { setObservedAt(hostReading ? Date.now() : undefined); }, [hostReading]);
  const identity = useMemo((): IdentityInput => ({
    // A chat-index host (`machine:<name>`) that the roster does not list: show the machine name.
    hostName: conversation?.targetHostId ? connection.hosts.find(host => host.id === conversation.targetHostId)?.name ?? conversation.targetHostId.replace(/^machine:/, "") : selfHost?.name ?? (connection.host || undefined),
    hostId: conversation?.targetHostId ?? selfHost?.id,
    harnessName,
    profile: conversation?.profileName ?? conversation?.profileId,
    sessionId: conversation?.sessionId,
    // Summary/roster model is exact-session metadata; a fresh context reading takes precedence.
    ...(conversation?.sessionModel?.sessionId === conversation?.sessionId && conversation?.sessionModel
      ? { model: conversation.sessionModel.model } : {}),
    // Never a default name: unknown unless the host reported it for this exact session.
    ...hostIdentity(hostReading ?? undefined, conversation?.sessionId, observedAt),
  }), [conversation?.targetHostId, conversation?.profileName, conversation?.profileId, conversation?.sessionId, conversation?.sessionModel, connection.hosts, connection.host, selfHost?.id, selfHost?.name, harnessName, hostReading, observedAt]);
  // The badge's tree: other chats to warp to (any host this pairing reaches) and models for the next turn.
  const allConversations = store.use(s => s.conversations);
  const indexList = chatIndexStore.use(s => s.lists[DEFAULT_QUERY]?.list);
  const routes = useMemo(() => treeOpen ? sessionRoutes({
    conversations: allConversations, currentId: conversation?.id, address: settings?.address, hosts: connection.hosts, harnesses: connection.harnesses,
    summaries: indexList ? [...indexList.head, ...indexList.rows.filter((row): row is ChatSummary => row !== null)] : [],
  }) : [], [treeOpen, allConversations, conversation?.id, settings?.address, connection.hosts, connection.harnesses, indexList]);
  const hostRoles = useHostModelRoles(settings, windowed && treeOpen);
  const models = useMemo(() => modelChoices({ reported: identity.model, requested: conversation?.modelOverride, roles: hostRoles }), [identity.model, conversation?.modelOverride, hostRoles]);
  // The bridge applies a model only over ACP: a Hermes chat already attached to a gateway session on this
  // host refuses overrides, so the badge says so instead of offering a choice that would fail the turn.
  const modelSwitchable = !(harnessId === "hermes" && conversation?.sessionId && (!conversation.targetHostId || connection.hosts.some(host => host.self && host.id === conversation.targetHostId)));
  const warp = useCallback((id: string) => {
    if (id === conversation?.id) return;
    // A host-index row becomes a phone chat only now, exactly as opening it from Chats does.
    const summary = id.startsWith("remote:") ? summaryByKey(id.slice(7)) : undefined;
    if (summary) openChat(summary); else setActive(id);
    // The window now shows the other chat; its badge starts closed.
    setTreeOpen(false);
    // A route draft seeded the chat it was opened for, not the one the owner warped to.
    if (route.params?.draft !== undefined) navigation.setParams({ draft: undefined });
  }, [conversation?.id, navigation, route.params?.draft]);
  const queuedCount = conversation ? queuedParts(conversation).length : 0;
  const detailMode = conversation?.detailMode ?? "Compact";
  const menuRows = useMemo((): ComposerMenuRow[] => {
    const rows: ComposerMenuRow[] = [];
    if (harnessId === "hermes" && conversation) rows.push({
      id: "surface", label: "Surface", value: surfaceValue(liveOn), values: ["Hermes chat", "Live surface"], index: liveOn ? 1 : 0,
      run: () => selectLive(!liveOn), inspect: index => selectLive(index === 1),
    });
    rows.push({
      id: "details", label: "Thinking & tools", value: detailMode, values: [...DETAIL_MODES], index: Math.max(0, DETAIL_MODES.indexOf(detailMode)),
      run: () => { const active = conversation ?? createConversation(harnessId); setDetailMode(active.id, DETAIL_MODES[(DETAIL_MODES.indexOf(detailMode) + 1) % DETAIL_MODES.length] ?? "Compact"); },
      inspect: index => { const mode = DETAIL_MODES[index]; if (mode) setDetailMode((conversation ?? createConversation(harnessId)).id, mode); },
    });
    if (conversation) rows.push({ id: "summaries", label: "Thinking summaries", value: conversation.summariesEnabled ? "On · next turn" : "Off", run: () => setThinkingSummaries(conversation.id, !conversation.summariesEnabled) });
    // The context window, by name: the same grid card the composer gauge opens on a tap.
    const reading = context.snapshot?.maximum ? `~${Math.round(Math.min(1, context.snapshot.used / context.snapshot.maximum) * 100)}%` : "Unknown";
    rows.push({ id: "context", label: "Context", value: `${reading} · grid`, run: () => { if (!context.open) context.toggle(); } });
    rows.push({ id: "annotate", label: "Annotate", value: "S Pen or finger", run: () => enterAnnotation() });
    rows.push({ id: "council", label: "Council", value: "Brief + reports ›", run: () => openCouncil("chat", harnessId === "hermes" && conversation?.sessionId ? {
      session: conversation.sessionId, profile: conversation.profileId ?? "default", host: conversation.targetHostId,
    } : undefined) });
    if (approvalCount > 0) rows.push({ id: "approvals", label: "Approvals", value: `${approvalCount} pending${approvalDryRun ? " · preview" : ""} ›`, run: () => navigation.navigate("Approvals") });
    rows.push({
      id: "harness", label: "Harness", value: `${harnessName} · Change…`, run: () => setPickerVisible(true),
      // Holding the row lists the harnesses this bridge can run; tapping it still opens the full picker.
      options: connection.harnesses.filter(h => h.available).map(h => ({ id: h.id, label: h.name, selected: h.id === harnessId, run: () => onSelectHarness(h.id) })),
    });
    return rows;
  }, [harnessId, conversation, liveOn, selectLive, detailMode, context, approvalCount, approvalDryRun, navigation, harnessName, setPickerVisible, connection.harnesses, onSelectHarness]);

  const dockBody = <>
    <WorkersStrip workers={workers} />
    {voice.state.phase === "error" ? <View style={styles.liveRow}>
      <Text accessibilityRole="alert" style={[styles.liveNote, { flex: 1 }]}>{voice.state.note}</Text>
      <PressScale accessibilityRole="button" accessibilityLabel="Retry Live voice" onPress={() => void voice.start()} style={styles.liveChip}><Text style={styles.liveChipText}>Retry voice</Text></PressScale>
    </View> : null}
    {windowed && voiceActive ? <VoiceCaptionStrip state={voice.state} /> : null}
    {windowed && voiceActive ? <View testID="window-voice-controls" style={[styles.liveRow, thumb.row]}>
      <VoiceCaptionsToggle style={styles.liveChip} />
      <PressScale testID="voice-mute" accessibilityRole="button" accessibilityLabel={voice.state.muted ? "Unmute voice microphone" : "Mute voice microphone"} onPress={voice.mute} style={styles.liveChip}><Text style={styles.liveChipText}>{voice.state.muted ? "Unmute" : "Mute"}</Text></PressScale>
      <PressScale testID="voice-end" accessibilityRole="button" accessibilityLabel="End voice call" onPress={() => void voice.stop()} style={styles.liveChip}><Text style={styles.liveChipText}>{voice.state.phase === "connecting" ? "Cancel connection" : "End voice"}</Text></PressScale>
    </View> : null}
    {windowed ? null : <View style={styles.liveRow}>
      <PressScale accessibilityRole="button" accessibilityLabel="Choose harness" onPress={() => { haptic.select(); setPickerVisible(true); }} style={styles.liveChip}><Text style={styles.liveChipText}>{harnessName} · Change</Text></PressScale>
      {approvalCount > 0 ? <PressScale accessibilityRole="button" accessibilityLabel={`Review ${approvalCount} approvals${approvalDryRun ? ", preview only" : ""}`} onPress={() => { haptic.select(); navigation.navigate("Approvals"); }} style={styles.approval}><Text style={styles.approvalText}>{approvalCount} approvals{approvalDryRun ? " · preview" : ""} ›</Text></PressScale> : null}
    </View>}
    {chatOptions && !windowed ? <>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 16, gap: 4 }}>
      {/* Temporary entry point until the page-aware composer filter menu lands (sol-density-dial). */}
      <PressScale accessibilityRole="button" accessibilityLabel="Annotate this screen" onPress={() => { haptic.select(); enterAnnotation(); }} style={{ minHeight: 32, paddingHorizontal: 8, justifyContent: "center" }}><Text style={{ ...type.mono, fontSize: 11, color: colors.gold }}>✎ Annotate</Text></PressScale>
      <PressScale accessibilityRole="button" accessibilityLabel="Learn mode" onPress={() => { haptic.select(); setPillMode("learn"); }} style={{ minHeight: 32, paddingHorizontal: 8, justifyContent: "center" }}><Text style={{ ...type.mono, fontSize: 11, color: colors.gold }}>◎ Learn</Text></PressScale>
      <PressScale accessibilityRole="button" accessibilityLabel="Quick action mode" onPress={() => { haptic.select(); setPillMode("quick"); }} style={{ minHeight: 32, paddingHorizontal: 8, justifyContent: "center", marginRight: "auto" }}><Text style={{ ...type.mono, fontSize: 11, color: colors.gold }}>⚡ Quick</Text></PressScale>
      <Text style={{ ...type.mono, color: colors.textTertiary, fontSize: 10, marginRight: 6 }}>Thinking & tools</Text>
      {DETAIL_MODES.map(mode => <PressScale key={mode} accessibilityRole="button" accessibilityLabel={`Details ${mode}`} accessibilityState={{ selected: (conversation?.detailMode ?? "Compact") === mode }} onPress={() => { const active = conversation ?? createConversation(harnessId); setDetailMode(active.id, mode); }} style={{ minHeight: 32, paddingHorizontal: 8, justifyContent: "center" }}><Text style={{ ...type.mono, fontSize: 11, color: (conversation?.detailMode ?? "Compact") === mode ? colors.gold : colors.textTertiary }}>{mode}</Text></PressScale>)}
    </View>
    </> : null}
    {permissionCards.map(record => <PermissionCard key={record.turnId + "/" + record.requestId} requestId={record.requestId} turnId={record.turnId}
      options={record.options} deadlineAt={record.deadlineAt} phase={record.phase} onChoose={optionId => permissionRequests.decide(record, optionId)} />)}
    {conversation && !liveOn ? <QueuedStack conversation={conversation} canSteer={online && !targetError && canSteer(harnessId, conversation.sessionId, thinking.phase, liveOn)} onSteer={() => { const payload = takeQueuedForSteer(conversation.id); if (payload) sendTurn(payload.text, payload.attachments, conversation, "steer"); }} /> : null}
    {!liveOn ? <EphemeralPinDock /> : null}
    <Composer
      draftKey={conversation?.id}
      context={context}
      key={`${conversation?.id ?? harnessId}:${composerDraft ?? (debugAttachments ? "debug-attachments" : "composer")}`}
      initialAttachments={isDebugActive() ? debugAttachments ?? undefined : undefined}
      sharedDraft={sharedDraft}
      onSharedDraftConsumed={id => { if (conversation) consumeSharedDraft(conversation.id, id); }}
      disabled={!online || targetError !== undefined || (liveOn && live.status !== "ready")}
      streaming={liveOn ? live.busy : conversation ? conversationBusy(conversation.id) : false}
      steerBusy={canSteer(harnessId, conversation?.sessionId, thinking.phase, liveOn)}
      initialText={composerDraft}
      queuePreview={conversation?.queuePreview}
      onQueuePreviewChange={text => { if (conversation) changeQueuePreview(conversation.id, text); }}
      onSaveQueuePreview={() => { if (conversation) saveQueuePreview(conversation.id); }}
      harness={harnessId}
      model={identity.model}
      modelOverride={conversation?.modelOverride}
      rateLabel={rateLabel}
      rateRecent={rateRecent}
      onChooseHarness={() => { haptic.select(); setPickerVisible(true); }}
      onChangeModel={next => {
        const active = conversation ?? createConversation(harnessId);
        setConversationModel(active.id, next);
      }}
      blurTarget={liveOn ? undefined : blurTarget}
      cwd={conversation?.cwd}
      placeholder={liveOn ? (live.askHermes ? "Ask Hermes through the live surface" : "Live surface · quick reply") : composerPlaceholder({
        online,
        streaming: Boolean(streamingMessage),
        queued: queuedCount,
        openIn: conversation?.openIn,
        harness: harnessId,
        harnessName,
      })}
      onSend={(text, attachments, mode) => {
        if (liveOn && !attachments.length) onLiveSend(text);
        else {
          if (liveOn && conversation) setLiveOpen(conversation.id, false);
          onSend(text, attachments, mode);
        }
      }}
      onCaptureSaved={() => { if (composerDraft !== undefined) navigation.setParams({ draft: undefined }); }}
      onStop={onStop}
      onVoice={onVoice}
      voiceCall={voiceCall}
    />
  </>;

  const optionsTrigger = <ComposerActionMenu
    testID="chat-window-options"
    label={`Options. Current surface: ${liveOn ? "Live surface" : "Chat"}`}
    rows={menuRows}
    open={menuOpen}
    onOpenChange={setMenuOpen}
  >
    <View style={styles.optionsTrigger}>
      <Feather name="sliders" size={15} color={colors.textMuted} />
      <Text style={styles.optionsTriggerText}>{liveOn ? "Live" : "Chat"}</Text>
      {approvalCount > 0 ? <View accessibilityLabel={`${approvalCount} approvals pending`} style={styles.approvalDot} /> : null}
    </View>
  </ComposerActionMenu>;

  // Ambient orb loops force a Fabric commit of the whole transcript every frame (UI thread 100%, p50 36 ms).
  // Keep them still in the chat; ShimmerText (Skia) still shows live activity.
  return (
    <EphemeralPins thread={conversation?.id}>
    <OrbActivity active={false}>
    {/* collapsable={false}: see useThemedSurface. */}
    <Animated.View collapsable={false} style={[styles.screen, wallpaper && { backgroundColor: "transparent" }, { paddingTop: windowed ? pillReserve(pill, deviceTop) : insets.top }, themedSurface, morph.style]} renderToHardwareTextureAndroid={morph.settling} aria-busy={windowed && morph.settling} testID={windowed ? "chat-window" : undefined}>{wallpaper || themedSurface ? null : <Canvas />}
      {windowed ? <>
        <WindowPill geometry={pill} title={conversation?.title || harnessName}
          status={pillStatus({ online, phase: thinking.phase, tool: thinking.tool, voicePhase: voiceCall?.phase, queued: queuedCount })}
          primary={pillPrimary({ online, phase: thinking.phase, tool: thinking.tool, voicePhase: voiceCall?.phase, queued: queuedCount })}
          open={navOpen} onToggle={() => setNavOpen(value => !value)} />
        {navOpen ? <AppNav navigation={navigation} tab={1} /> : null}
      </> : <>
      <AppNav navigation={navigation} tab={1} />
      <ScreenHeader compact title={conversation?.title || harnessName} onBack={() => screenBack(navigation)} />
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: chatOptions }} accessibilityLabel="Chat options" onPress={() => setChatOptions(v => !v)} style={styles.optionsToggle}><Text style={styles.optionsToggleText}>{chatOptions ? "Hide options" : "Options"}</Text></Pressable>
      </>}
      <ConnectionPill />
      {chatOptions && !windowed ? <View>
      {conversation ? <PressScale accessibilityRole="switch" accessibilityLabel="Thinking summaries" accessibilityState={{ checked: conversation.summariesEnabled === true }} onPress={() => setThinkingSummaries(conversation.id, !conversation.summariesEnabled)} style={styles.liveRow}><Text style={styles.liveNote}>Thinking summaries · {conversation.summariesEnabled ? "on" : "off"} · next turn</Text></PressScale> : null}
      {targetError ? <Text accessibilityRole="alert" style={styles.targetError}>{targetError}</Text> : null}
      {!targetError && conversation?.openIn ? (
        <Text accessibilityRole="text" style={styles.handoffNote}>
          {sessionViewerLabel(conversation.openIn, conversation.targetHostId, connection)}
        </Text>
      ) : null}
      {harnessId === "hermes" ? (
        <View accessibilityRole="tablist" accessibilityLabel="Chat surface" style={styles.liveRow}>
          {[false, true].map(isLive => {
            const selected = liveOn === isLive;
            const label = isLive ? "Live surface" : "Hermes chat";
            return <PressScale key={label} accessibilityRole="tab" accessibilityLabel={label}
              accessibilityState={{ selected }} aria-selected={selected}
              onPress={() => selectLive(isLive)} style={[styles.liveChip, selected && styles.liveChipOn]}>
              <Text style={[styles.liveChipText, selected && styles.liveChipTextOn]}>{selected ? "✓ " : ""}{label}</Text>
            </PressScale>;
          })}
        </View>
      ) : null}
      </View> : null}
      {liveOn && conversation ? <KeyboardInsetView style={styles.body}><LiveSurface conversationId={conversation.id} /></KeyboardInsetView> : <KeyboardInsetView style={styles.body} onOpen={scrollToNewest}>
        {/* Absolute overlays must use the unpadded list viewport, not the IME inset box. */}
        <View ref={viewportRef} style={styles.viewport} testID="transcript-viewport">
        <BlurTargetView ref={blurTarget} style={styles.body}><FlashList
          ref={listRef}
          data={visibleMessages}
          extraData={external}
          renderItem={({ item }) => item.truncated ? <View>
            <MessageRow conversationId={conversation?.id} message={item} detailMode={conversation?.detailMode ?? "Compact"} harnessId={harnessId} thinking={item.id === latestAssistant?.id ? external : undefined} />
            <PressScale accessibilityRole="button" accessibilityLabel="Show full message" onPress={() => showFull(item.id)} style={styles.showFull}><Text style={styles.showFullText}>Show full message</Text></PressScale>
          </View> : <MessageRow conversationId={conversation?.id} message={item} detailMode={conversation?.detailMode ?? "Compact"} harnessId={harnessId} thinking={item.id === latestAssistant?.id ? external : undefined} />}
          keyExtractor={keyExtractor}
          getItemType={getItemType}
          onViewableItemsChanged={onViewableMessages}
          viewabilityConfig={REPLY_VIEWABILITY}
          maintainVisibleContentPosition={{ startRenderingFromBottom: true }}
          onStartReached={history.canLoadOlder ? history.loadOlder : undefined}
          onStartReachedThreshold={0.5}
          ListHeaderComponent={history.loading ? <SkeletonRow /> : null}
          onScrollBeginDrag={() => { dragging.current = true; }}
          onScroll={event => {
            const { contentSize, layoutMeasurement, contentOffset } = event.nativeEvent;
            scrollMax.current = Math.max(0, contentSize.height - layoutMeasurement.height);
            const moved = Math.abs(contentOffset.y - previousOffset.current) > 1;
            previousOffset.current = contentOffset.y;
            // Programmatic following may move the viewport; only owner scrolls detach it.
            const byOwner = dragging.current || (Platform.OS === "web" && Date.now() - userScrollAt.current < USER_SCROLL_MS);
            const atLatest = followsLatest(contentSize.height, layoutMeasurement.height, contentOffset.y);
            if (!moved || !byOwner) return;
            setFollow(atLatest);
          }}
          scrollEventThrottle={16}
          onContentSizeChange={scrollToNewest}
          contentContainerStyle={[styles.listContent, thumb.railPadding(44)]}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View style={styles.empty}>
              <AgentOrb size={64} thinking={thinking} label={`${harnessName} ${caption}`} />
              <Text style={styles.emptyTitle}>{harnessName}</Text>
              <Text style={styles.emptySubtitle}>
                {online && (identity.hostName || connection.host) ? `on ${identity.hostName || connection.host}` : "Ask anything"}
              </Text>
            </View>
          }
        /></BlurTargetView>
        <PromptRail anchors={anchors} following={following} live={Boolean(streamingMessage)} onJump={jumpPrompt}
          onContinue={prompt => { const anchor = anchors[prompt]; if (anchor) navigation.setParams({ draft: `Continue from prompt ${prompt + 1}: ${anchor.text.split("\n")[0]}\nResult: ${anchor.summary}\n\n` }); }}
          onLatest={() => { dragging.current = false; setFollow(true); scrollToNewest(); }} />
        </View>
      </KeyboardInsetView>}
      <KeyboardDock style={windowed ? styles.windowDock : undefined}>
        {windowed ? <WindowDock
          identity={identity}
          title={conversation?.title || harnessName}
          options={optionsTrigger}
          onAnnotate={enterAnnotation}
          treeOpen={treeOpen}
          onTree={setTreeOpen}
          requestedModel={conversation?.modelOverride}
          models={models}
          onModel={modelSwitchable ? model => setConversationModel((conversation ?? createConversation(harnessId)).id, model) : undefined}
          routes={routes}
          onWarp={warp}
          onClose={closeWindow}
          notice={targetError ? <Text accessibilityRole="alert" style={styles.targetError}>{targetError}</Text>
            : conversation?.openIn ? <Text accessibilityRole="text" style={styles.handoffNote}>{sessionViewerLabel(conversation.openIn, conversation.targetHostId, connection)}</Text> : null}
        >{dockBody}</WindowDock> : dockBody}
      </KeyboardDock>
      <HarnessPicker
        visible={pickerVisible}
        harnesses={connection.harnesses}
        selected={harnessId}
        onSelect={onSelectHarness}
        onClose={() => setPickerVisible(false)}
      />
    </Animated.View>
    </OrbActivity>
    </EphemeralPins>
  );
}

const styles = StyleSheet.create({
  windowDock: {
    backgroundColor: glass.fillRaised, borderTopLeftRadius: 18, borderTopRightRadius: 18,
    borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0, borderColor: glass.hair2, paddingTop: space.xs,
  },
  optionsTrigger: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  optionsTriggerText: { ...type.label, color: colors.textMuted, letterSpacing: 0 },
  approvalDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warn },
  optionsToggle: { alignSelf: "flex-start", marginLeft: 20, marginTop: -2, marginBottom: 4, paddingVertical: 4 },
  optionsToggleText: { ...type.mono, fontSize: 10, color: colors.textFaint },
  screen: { flex: 1, backgroundColor: colors.bg },
  approval: { minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.lg, borderBottomWidth: 1, borderColor: colors.hair },
  approvalText: { ...type.small, color: colors.warn },
  targetError: { color: colors.danger, ...type.small, paddingHorizontal: space.lg, paddingVertical: space.sm },
  handoffNote: { color: colors.textTertiary, ...type.small, paddingHorizontal: space.lg, paddingVertical: space.sm },
  body: { flex: 1 },
  viewport: { flex: 1, minHeight: 0 },
  listContent: { paddingVertical: space.sm },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: "45%" },
  emptyTitle: { color: colors.text, ...type.title },
  emptySubtitle: { color: colors.textMuted, ...type.body, marginTop: 6 },
  liveRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.xs },
  liveChip: { minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: glass.hair, backgroundColor: glass.fillChip, paddingHorizontal: space.md, justifyContent: "center" },
  liveChipOn: { borderColor: colors.gold, backgroundColor: glass.fillChipOn },
  liveChipText: { ...type.label, color: colors.textMuted },
  liveChipTextOn: { color: colors.gold },
  liveNote: { ...type.mono, color: colors.textTertiary, flex: 1 },
  showFull: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: space.lg },
  showFullText: { ...type.label, color: colors.gold },
});

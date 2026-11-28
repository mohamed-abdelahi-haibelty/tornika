import { errorName } from "./problems";

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
};

export async function iceGathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    const complete = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      clearTimeout(deadline);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") complete();
    };
    const deadline = setTimeout(complete, 1_500);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** True only when the browser will give the microphone without asking. */
export async function microphoneGranted(): Promise<boolean> {
  const browser: { permissions?: Permissions } = navigator;
  try {
    const status = await browser.permissions?.query({ name: "microphone" });
    return status?.state === "granted";
  } catch {
    return false;
  }
}

/** The microphone track, or the browser's error name (for example `NotAllowedError`). */
export async function captureMicrophone(): Promise<
  { track: MediaStreamTrack } | { track: null; error: string | undefined }
> {
  const navigatorWithSession: Navigator & { audioSession?: { type: string } } = navigator;
  try {
    if (navigatorWithSession.audioSession)
      navigatorWithSession.audioSession.type = "play-and-record";
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    const [track, ...extra] = stream.getAudioTracks();
    for (const unused of extra) unused.stop();
    return track === undefined ? { track: null, error: "NoAudioTrack" } : { track };
  } catch (error) {
    return { track: null, error: errorName(error) };
  }
}

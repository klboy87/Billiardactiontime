type ZoomCap = { min?: number; max?: number };

/** Rear camera, as wide as the phone will allow. Falls back if ultra-wide zoom is rejected. */
export async function openRearCamera(facing: "environment" | "user" = "environment"): Promise<MediaStream> {
  const attempts: MediaTrackConstraints[] = [
    wide(facing, true),
    wide(facing, false),
    { facingMode: { ideal: facing } },
  ];
  let stream: MediaStream | null = null;
  let last: unknown;
  for (const video of attempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      break;
    } catch (error) {
      last = error;
    }
  }
  if (!stream) throw last instanceof Error ? last : new Error("Camera failed");
  await widen(stream);
  return stream;
}

function wide(facing: "environment" | "user", zoom: boolean): MediaTrackConstraints {
  const video: MediaTrackConstraints = {
    facingMode: { ideal: facing },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    aspectRatio: { ideal: 16 / 9 },
  };
  if (zoom) (video as MediaTrackConstraints & { zoom: number }).zoom = 0.5;
  return video;
}

async function widen(stream: MediaStream) {
  const track = stream.getVideoTracks()[0];
  const caps = track.getCapabilities?.() as { zoom?: ZoomCap } | undefined;
  const min = caps?.zoom?.min;
  if (typeof min !== "number") return;
  try {
    await track.applyConstraints({ advanced: [{ zoom: min } as MediaTrackConstraintSet] });
  } catch {
    /* The phone kept its default lens. The picture still shows. */
  }
}

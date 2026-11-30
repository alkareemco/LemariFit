export interface AvatarPoseLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface AvatarPoseValidationResult {
  valid: boolean;
  reason: string | null;
  summary: string;
  detectedParts: {
    head: boolean;
    torso: boolean;
    hips: boolean;
    knees: boolean;
    ankles: boolean;
    fullSpanOk: boolean;
  };
}

function isPointVisible(pt: AvatarPoseLandmark | undefined, minVis: number = 0.35): boolean {
  if (!pt) return false;
  const vis = typeof pt.visibility === 'number' ? pt.visibility : 1;
  return vis >= minVis && Number.isFinite(pt.x) && Number.isFinite(pt.y);
}

/**
 * Validates that an avatar upload matches the full-body standing framing of the demo model
 * (head, shoulders, hips, knees, and ankles/feet all cleanly inside frame).
 */
export function validateFullBodyPoseLandmarks(
  landmarks: AvatarPoseLandmark[] | null | undefined,
): AvatarPoseValidationResult {
  const emptyParts = {
    head: false,
    torso: false,
    hips: false,
    knees: false,
    ankles: false,
    fullSpanOk: false,
  };

  if (!landmarks || landmarks.length < 29) {
    return {
      valid: false,
      reason:
        'Foto ditolak: Tubuh tidak terdeteksi. Pastikan 1 orang berdiri penuh dari kepala sampai sepatu di tengah frame dengan pencahayaan jelas (seperti foto demo Alya), lalu foto/upload ulang.',
      summary: 'Tubuh tidak terdeteksi',
      detectedParts: emptyParts,
    };
  }

  const nose = landmarks[0];
  const leftEye = landmarks[2];
  const rightEye = landmarks[5];
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  const leftKnee = landmarks[25];
  const rightKnee = landmarks[26];
  const leftAnkle = landmarks[27];
  const rightAnkle = landmarks[28];

  const headRef = isPointVisible(nose, 0.4)
    ? nose
    : isPointVisible(leftEye, 0.4)
      ? leftEye
      : rightEye;

  const headOk =
    Boolean(headRef) &&
    isPointVisible(headRef, 0.4) &&
    headRef!.y >= 0.015 &&
    headRef!.y <= 0.48 &&
    headRef!.x >= 0.1 &&
    headRef!.x <= 0.9;

  const torsoOk =
    isPointVisible(leftShoulder, 0.38) &&
    isPointVisible(rightShoulder, 0.38) &&
    leftShoulder.x >= 0.05 &&
    rightShoulder.x >= 0.05 &&
    leftShoulder.x <= 0.95 &&
    rightShoulder.x <= 0.95 &&
    Math.abs(leftShoulder.x - rightShoulder.x) >= 0.04;

  const hipsOk =
    isPointVisible(leftHip, 0.35) &&
    isPointVisible(rightHip, 0.35) &&
    leftHip.y <= 0.86 &&
    rightHip.y <= 0.86;

  const visibleKnees = [leftKnee, rightKnee].filter(
    (k) => isPointVisible(k, 0.32) && k.y <= 0.96,
  );
  const kneesOk = visibleKnees.length >= 1;

  const visibleAnkles = [leftAnkle, rightAnkle].filter(
    (a) => isPointVisible(a, 0.32) && a.y >= 0.48 && a.y <= 0.992,
  );
  const anklesOk = visibleAnkles.length >= 1;

  const ankleY =
    visibleAnkles.length > 0
      ? Math.max(...visibleAnkles.map((a) => a.y))
      : 0;
  const topY = headRef ? headRef.y : Math.min(leftShoulder?.y ?? 1, rightShoulder?.y ?? 1);
  const bodySpan = ankleY - topY;
  const fullSpanOk = headOk && anklesOk && bodySpan >= 0.42;

  const detectedParts = {
    head: headOk,
    torso: torsoOk,
    hips: hipsOk,
    knees: kneesOk,
    ankles: anklesOk,
    fullSpanOk,
  };

  if (!headOk) {
    return {
      valid: false,
      reason:
        'Foto ditolak: Bagian kepala/wajah tidak terdeteksi utuh atau terpotong di atas. Sisakan ruang di atas kepala seperti foto demo Alya, lalu ulangi.',
      summary: 'Kepala tidak terdeteksi utuh',
      detectedParts,
    };
  }

  if (!torsoOk) {
    return {
      valid: false,
      reason:
        'Foto ditolak: Posisi bahu & badan atas tidak terdeteksi jelas. Berdiri tegak menghadap kamera, lalu foto/upload ulang.',
      summary: 'Bahu & badan atas tidak jelas',
      detectedParts,
    };
  }

  if (!hipsOk) {
    return {
      valid: false,
      reason:
        'Foto ditolak: Foto terlalu dekat (pinggul ke bawah tidak terdeteksi / terpotong). Gunakan foto full-body dari kepala sampai sepatu seperti foto demo Alya, lalu ulangi.',
      summary: 'Terlalu dekat — hanya setengah badan atas',
      detectedParts,
    };
  }

  if (!kneesOk || !anklesOk) {
    return {
      valid: false,
      reason:
        'Foto ditolak: Bagian kaki & pergelangan kaki tidak terdeteksi (close-up / setengah badan). Mundur agar seluruh tubuh dari kepala sampai sepatu masuk penuh ke frame seperti foto demo, lalu ulangi.',
      summary: 'Kaki / sepatu tidak terdeteksi (bukan full-body)',
      detectedParts,
    };
  }

  if (!fullSpanOk) {
    return {
      valid: false,
      reason:
        'Foto ditolak: Ukuran tubuh terlalu kecil atau membungkuk di frame. Berdiri tegak memenuhi tinggi frame dari kepala hingga kaki seperti foto demo, lalu ulangi.',
      summary: 'Proporsi tubuh tidak full-body',
      detectedParts,
    };
  }

  return {
    valid: true,
    reason: null,
    summary: 'Full-body terdeteksi (kepala sampai kaki lengkap — siap untuk Try-On konsisten).',
    detectedParts,
  };
}

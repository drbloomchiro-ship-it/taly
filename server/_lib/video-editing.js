const MIN_SEGMENT_SECONDS = 0.05;

function toFiniteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function positiveNumber(value, label) {
  const number = toFiniteNumber(value, NaN);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${label} must be greater than 0.`);
  }
  return number;
}

function nonNegativeNumber(value, label) {
  const number = toFiniteNumber(value, NaN);
  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`${label} must be 0 or greater.`);
  }
  return number;
}

function positiveInteger(value, label) {
  const number = positiveNumber(value, label);
  if (!Number.isInteger(number)) {
    throw new Error(`${label} must be a whole number.`);
  }
  return number;
}

function normalizeCutSegments({ start, end, segments } = {}) {
  const rawSegments = Array.isArray(segments) && segments.length > 0 ? segments : [{ start, end }];

  return rawSegments.map((segment, index) => {
    const segmentStart = nonNegativeNumber(segment?.start, `segments[${index}].start`);
    const segmentEnd = positiveNumber(segment?.end, `segments[${index}].end`);

    if (segmentEnd - segmentStart < MIN_SEGMENT_SECONDS) {
      throw new Error(`segments[${index}] must be at least ${MIN_SEGMENT_SECONDS}s long.`);
    }

    return { start: segmentStart, end: segmentEnd };
  });
}

export function buildCutTrimFfmpegArgs({ inputPath, outputPath, start = 0, end, segments } = {}) {
  if (!inputPath || !outputPath) {
    throw new Error("inputPath and outputPath are required.");
  }

  const normalizedSegments = normalizeCutSegments({ start, end, segments });
  if (normalizedSegments.length !== 1) {
    throw new Error("buildCutTrimFfmpegArgs accepts exactly one segment. Use buildSegmentedCutFfmpegPlan for multiple segments.");
  }

  const segment = normalizedSegments[0];

  return [
    "-hide_banner",
    "-y",
    "-ss",
    String(segment.start),
    "-to",
    String(segment.end),
    "-i",
    inputPath,
    "-map",
    "0",
    "-c",
    "copy",
    "-avoid_negative_ts",
    "make_zero",
    outputPath,
  ];
}

export function buildSegmentedCutFfmpegPlan({ inputPath, outputPath, workdir, segments } = {}) {
  if (!inputPath || !outputPath || !workdir) {
    throw new Error("inputPath, outputPath, and workdir are required.");
  }

  const normalizedSegments = normalizeCutSegments({ segments });
  const segmentPaths = normalizedSegments.map((_, index) => `${workdir}/segment-${index}.mp4`);
  const concatListPath = `${workdir}/segments.txt`;

  return {
    concatListPath,
    concatListText: segmentPaths.map((path) => `file '${path.replace(/'/g, "'\\''")}'`).join("\n"),
    segmentArgs: normalizedSegments.map((segment, index) => [
      "-hide_banner",
      "-y",
      "-ss",
      String(segment.start),
      "-to",
      String(segment.end),
      "-i",
      inputPath,
      "-map",
      "0",
      "-c",
      "copy",
      "-avoid_negative_ts",
      "make_zero",
      segmentPaths[index],
    ]),
    concatArgs: [
      "-hide_banner",
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      concatListPath,
      "-map",
      "0",
      "-c",
      "copy",
      outputPath,
    ],
  };
}

export function buildCropFfmpegArgs({ inputPath, outputPath, x = 0, y = 0, width, height } = {}) {
  if (!inputPath || !outputPath) {
    throw new Error("inputPath and outputPath are required.");
  }

  const cropX = nonNegativeNumber(x, "x");
  const cropY = nonNegativeNumber(y, "y");
  const cropWidth = positiveInteger(width, "width");
  const cropHeight = positiveInteger(height, "height");

  return [
    "-hide_banner",
    "-y",
    "-i",
    inputPath,
    "-map",
    "0:v:0",
    "-map",
    "0:a?",
    "-vf",
    `crop=${cropWidth}:${cropHeight}:${cropX}:${cropY}`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "copy",
    "-movflags",
    "+faststart",
    outputPath,
  ];
}

export function buildVideoEditPlan({ mode, inputPath, outputPath, workdir, time = {}, crop = {} } = {}) {
  const normalizedMode = String(mode || "").trim().toLowerCase();

  if (normalizedMode === "cut" || normalizedMode === "trim") {
    const segments = Array.isArray(time.segments) ? time.segments : null;
    if (segments && segments.length > 1) {
      return {
        mode: "cut",
        type: "segmented-cut",
        plan: buildSegmentedCutFfmpegPlan({ inputPath, outputPath, workdir, segments }),
      };
    }

    return {
      mode: "cut",
      type: "single-cut",
      args: buildCutTrimFfmpegArgs({
        inputPath,
        outputPath,
        start: time.start,
        end: time.end,
        segments,
      }),
    };
  }

  if (normalizedMode === "crop") {
    return {
      mode: "crop",
      type: "crop",
      args: buildCropFfmpegArgs({
        inputPath,
        outputPath,
        x: crop.x,
        y: crop.y,
        width: crop.width,
        height: crop.height,
      }),
    };
  }

  throw new Error('mode must be "cut", "trim", or "crop".');
}

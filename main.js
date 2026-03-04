const fileInput = document.getElementById("fileInput");
const results = document.getElementById("results");

fileInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  results.innerHTML = "";

  for (const file of files) {
    const itemEl = createResultItem(file.name);
    results.appendChild(itemEl);

    try {
      const [arrayBuffer, dataUrl] = await Promise.all([
        readFileAsArrayBuffer(file),
        readFileAsDataURL(file)
      ]);

      const uint8 = new Uint8Array(arrayBuffer);
      const info = detectColorMode(uint8, file.type);

      updateResultItem(itemEl, info, dataUrl);
    } catch (err) {
      updateResultItem(itemEl, {
        mode: "Unknown",
        modeClass: "unknown",
        format: file.type || "Unknown format",
        note: "Could not read file"
      }, null);
    }
  }

  // reset input so selecting same files again works
  fileInput.value = "";
});

function readFileAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function createResultItem(filename) {
  const wrapper = document.createElement("div");
  wrapper.className = "result-item";

  const img = document.createElement("img");
  img.className = "thumb";
  wrapper.appendChild(img);

  const meta = document.createElement("div");
  meta.className = "meta";

  const nameEl = document.createElement("div");
  nameEl.className = "filename";
  nameEl.textContent = filename;

  const detailRow = document.createElement("div");
  detailRow.className = "detail-row";

  const modeEl = document.createElement("div");
  modeEl.className = "mode unknown";
  modeEl.textContent = "Checking…";

  const formatEl = document.createElement("div");
  formatEl.className = "format";
  formatEl.textContent = "";

  detailRow.appendChild(modeEl);
  detailRow.appendChild(formatEl);

  meta.appendChild(nameEl);
  meta.appendChild(detailRow);

  wrapper.appendChild(meta);

  return wrapper;
}

function updateResultItem(itemEl, info, dataUrl) {
  const img = itemEl.querySelector(".thumb");
  if (dataUrl) {
    img.src = dataUrl;
  }

  const modeEl = itemEl.querySelector(".mode");
  const formatEl = itemEl.querySelector(".format");

  modeEl.textContent = info.mode;
  modeEl.className = `mode ${info.modeClass || "unknown"}`;

  const parts = [];
  if (info.format) parts.push(info.format);
  if (info.note) parts.push(info.note);
  formatEl.textContent = parts.join(" • ");
}

function detectColorMode(bytes, mimeType) {
  const format = detectFormat(bytes, mimeType);

  if (format === "JPEG") {
    return detectJpegMode(bytes);
  }

  // PNG and most browser-supported formats are RGB
  if (format === "PNG" || format === "WEBP" || format === "GIF") {
    return {
      mode: "RGB (assumed)",
      modeClass: "rgb",
      format
    };
  }

  return {
    mode: "Unknown",
    modeClass: "unknown",
    format: format || (mimeType || "Unknown format"),
    note: "Cannot reliably detect"
  };
}

function detectFormat(bytes, mimeType) {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return "JPEG";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "PNG";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "WEBP";
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return "GIF";
  }
  if (mimeType) {
    return mimeType;
  }
  return null;
}

// Basic JPEG CMYK/RGB detection
function detectJpegMode(bytes) {
  let offset = 2; // skip SOI
  let componentsFromSOF = null;
  let isAdobeCMYK = false;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      break;
    }

    let marker = bytes[offset + 1];
    offset += 2;

    // Standalone markers
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }

    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) {
      break;
    }

    // APP14 Adobe marker
    if (marker === 0xee && length >= 12) {
      const id0 = bytes[offset + 2];
      const id1 = bytes[offset + 3];
      const id2 = bytes[offset + 4];
      const id3 = bytes[offset + 5];

      if (
        id0 === 0x41 && // 'A'
        id1 === 0x64 && // 'd'
        id2 === 0x6f && // 'o'
        id3 === 0x62 // 'b'
      ) {
        const transform = bytes[offset + 11]; // color transform
        if (transform === 2) {
          isAdobeCMYK = true;
        }
      }
    }

    // SOF markers: 0xC0–0xC3, 0xC5–0xC7, 0xC9–0xCB, 0xCD–0xCF
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (length >= 8) {
        const components = bytes[offset + 7];
        componentsFromSOF = components;
      }
      break;
    }

    offset += length;
  }

  if (componentsFromSOF === 4 || isAdobeCMYK) {
    return {
      mode: "CMYK (JPEG)",
      modeClass: "cmyk",
      format: "JPEG"
    };
  }

  if (componentsFromSOF === 3) {
    return {
      mode: "RGB (JPEG)",
      modeClass: "rgb",
      format: "JPEG"
    };
  }

  return {
    mode: isAdobeCMYK ? "CMYK (assumed)" : "RGB (assumed)",
    modeClass: isAdobeCMYK ? "cmyk" : "rgb",
    format: "JPEG",
    note: "Heuristic detection"
  };
}
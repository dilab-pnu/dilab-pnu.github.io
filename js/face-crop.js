// DI Lab @ PNU — Smart Face Detection & Equirectangular UV Cropper
// Automatically locates the face in uploaded or existing Member portraits and bakes
// a 512x256 equirectangular texture matching assets/face_uv_XX.jpg for 3D SD avatars.

(function () {
  function getImgDims(img) {
    const w = img.naturalWidth || img.videoWidth || img.width || 0;
    const h = img.naturalHeight || img.videoHeight || img.height || 0;
    return { w, h };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function rgbToHex(r, g, b) {
    const to2 = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
    return "#" + to2(r) + to2(g) + to2(b);
  }

  function extendBoxToChin(img, box) {
    const { w: natW, h: natH } = getImgDims(img);
    if (!natW || !natH || !box || !box.w || !box.h) return box;
    try {
      const cw = 96;
      const ch = 128;
      const rx = clamp(box.x, 0, natW - 1);
      const ry = clamp(box.y, 0, natH - 1);
      const rw = clamp(box.w, 8, natW - rx);
      const rh = clamp(box.h * 1.6, 8, natH - ry);

      const cv = document.createElement("canvas");
      cv.width = cw;
      cv.height = ch;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, rx, ry, rw, rh, 0, 0, cw, ch);
      const data = ctx.getImageData(0, 0, cw, ch).data;

      // Measure cheek skin baseline inside center-middle of box
      const cheekY0 = Math.floor((box.h * 0.35 / rh) * ch);
      const cheekY1 = Math.max(cheekY0 + 2, Math.floor((box.h * 0.68 / rh) * ch));
      const xStart = Math.floor(cw * 0.28);
      const xEnd = Math.ceil(cw * 0.72);
      let lumSum = 0;
      let lumCnt = 0;
      for (let y = cheekY0; y < Math.min(ch, cheekY1); y++) {
        for (let x = xStart; x < xEnd; x++) {
          const p = (y * cw + x) * 4;
          if (data[p + 3] < 64) continue;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          if (lum > 70 && cb >= 77 && cb <= 130 && cr >= 131 && cr <= 176) {
            lumSum += lum;
            lumCnt++;
          }
        }
      }
      if (lumCnt < 12) return box;
      const refLum = lumSum / lumCnt;

      // Scan downward along the central chin strip to find the under-chin shadow / neck transition
      const cx0 = Math.floor(cw * 0.34);
      const cx1 = Math.ceil(cw * 0.66);
      const scanStart = Math.max(2, Math.floor((box.h * 0.72 / rh) * ch));
      const scanEnd = Math.min(ch - 1, Math.floor((box.h * 1.48 / rh) * ch));
      let chinCanvasY = Math.floor((box.h / rh) * ch);
      let startedSkin = false;
      for (let y = scanStart; y <= scanEnd; y++) {
        let stripLum = 0;
        let skinHits = 0;
        let pxCount = 0;
        for (let x = cx0; x < cx1; x++) {
          const p = (y * cw + x) * 4;
          if (data[p + 3] < 64) continue;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          stripLum += lum;
          pxCount++;
          if (lum > 68 && cb >= 77 && cb <= 130 && cr >= 131 && cr <= 176) skinHits++;
        }
        if (!pxCount) continue;
        const avgLum = stripLum / pxCount;
        const skinFrac = skinHits / pxCount;
        if (skinFrac >= 0.45 && avgLum >= refLum * 0.78) {
          startedSkin = true;
          chinCanvasY = y;
        } else if (startedSkin && (skinFrac < 0.30 || avgLum < refLum * 0.72)) {
          break;
        }
      }

      const detectedBottom = ry + (chinCanvasY / ch) * rh;
      const chinH = detectedBottom - box.y + box.h * 0.06;
      const maxChinH = Math.min(natH - box.y, box.w * 1.55);
      if (chinH > box.h && chinH <= maxChinH) {
        return {
          x: box.x,
          y: box.y,
          w: box.w,
          h: chinH,
          method: box.method
        };
      }
    } catch (_) {}
    return box;
  }

  async function detectFaceBox(img) {
    const { w: natW, h: natH } = getImgDims(img);
    if (!natW || !natH) {
      return { x: 0, y: 0, w: 100, h: 100, method: "fallback" };
    }

    // Tier 1: Native Browser FaceDetector API (Chrome/Edge Shape Detection)
    if (typeof window.FaceDetector === "function") {
      try {
        const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
        const faces = await detector.detect(img);
        if (faces && faces.length > 0) {
          let best = faces[0].boundingBox;
          let bestArea = best.width * best.height;
          for (let i = 1; i < faces.length; i++) {
            const bb = faces[i].boundingBox;
            const area = bb.width * bb.height;
            if (area > bestArea) {
              best = bb;
              bestArea = area;
            }
          }
          if (best.width > 8 && best.height > 8) {
            return extendBoxToChin(img, {
              x: best.x,
              y: best.y,
              w: best.width,
              h: best.height,
              method: "native"
            });
          }
        }
      } catch (_) {}
    }

    // Tier 2: Pure-JS YCbCr Skin-Cluster + Chin-Inclusive Portrait Detection
    try {
      const maxDim = 160;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const cw = Math.max(16, Math.round(natW * scale));
      const ch = Math.max(16, Math.round(natH * scale));
      const scaleX = cw / natW;
      const scaleY = ch / natH;
      const cv = document.createElement("canvas");
      cv.width = cw;
      cv.height = ch;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, cw, ch);

      const scanH = Math.max(1, Math.floor(ch * 0.86));
      const imgData = ctx.getImageData(0, 0, cw, scanH);
      const data = imgData.data;

      const colProj = new Float32Array(cw);
      const rowProj = new Float32Array(scanH);
      let totalWeight = 0;
      let rawSkinCount = 0;

      for (let y = 0; y < scanH; y++) {
        const ny = y / ch;
        const vy = (ny - 0.45) / 0.34;
        const priorY = Math.exp(-(vy * vy));

        for (let x = 0; x < cw; x++) {
          const idx = (y * cw + x) * 4;
          const a = data[idx + 3];
          if (a < 64) continue;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const yLum = 0.299 * r + 0.587 * g + 0.114 * b;
          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

          if (yLum > 65 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173) {
            const nx = x / cw;
            const vx = (nx - 0.5) / 0.30;
            const wt = Math.exp(-(vx * vx)) * priorY;
            colProj[x] += wt;
            rowProj[y] += wt;
            totalWeight += wt;
            rawSkinCount++;
          }
        }
      }

      const skinRatio = rawSkinCount / (cw * scanH);
      if (skinRatio >= 0.02 && totalWeight > 0) {
        // Trim outer 12% tail noise horizontally
        let cumX = 0;
        let x0 = 0;
        let x1 = cw - 1;
        const loThresh = totalWeight * 0.12;
        const hiThresh = totalWeight * 0.88;
        let foundStart = false;
        for (let x = 0; x < cw; x++) {
          cumX += colProj[x];
          if (!foundStart && cumX >= loThresh) {
            x0 = x;
            foundStart = true;
          }
          if (cumX >= hiThresh) {
            x1 = x;
            break;
          }
        }

        // Preserve full lower face down to the chin (0.98 threshold, taller max aspect)
        let cumY = 0;
        let y0 = 0;
        let y1 = scanH - 1;
        const yLoThresh = totalWeight * 0.06;
        const yHiThresh = totalWeight * 0.98;
        let foundY0 = false;
        for (let y = 0; y < scanH; y++) {
          cumY += rowProj[y];
          if (!foundY0 && cumY >= yLoThresh) {
            y0 = y;
            foundY0 = true;
          }
          if (cumY >= yHiThresh) {
            y1 = y;
            break;
          }
        }

        const rawBoxW = Math.max(1, x1 - x0 + 1);
        const maxAllowedH = Math.round(rawBoxW * 1.75);
        if (y1 - y0 + 1 > maxAllowedH) {
          y1 = Math.min(scanH - 1, y0 + maxAllowedH);
        }
        const rawBoxH = Math.max(1, y1 - y0 + 1);
        const minCanvasDim = Math.min(cw, ch);

        if (rawBoxW >= minCanvasDim * 0.12 && rawBoxH >= minCanvasDim * 0.12) {
          return extendBoxToChin(img, {
            x: x0 / scaleX,
            y: y0 / scaleY,
            w: rawBoxW / scaleX,
            h: rawBoxH / scaleY,
            method: "skin"
          });
        }
      }
    } catch (_) {
      // Cross-origin canvas read blocked; fall through to Tier 3 safe portrait crop
    }

    // Tier 3: Safe portrait fallback
    return {
      x: natW * 0.22,
      y: natH * 0.12,
      w: natW * 0.56,
      h: Math.min(natH * 0.52, natW * 0.62),
      method: "fallback"
    };
  }

  function sampleRegionHex(img, rx, ry, rw, rh, fallbackHex) {
    try {
      const sw = 24;
      const sh = 24;
      const cv = document.createElement("canvas");
      cv.width = sw;
      cv.height = sh;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, rx, ry, Math.max(1, rw), Math.max(1, rh), 0, 0, sw, sh);
      const data = ctx.getImageData(0, 0, sw, sh).data;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let cnt = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
        cnt++;
      }
      if (cnt === 0) return fallbackHex;
      return rgbToHex(rSum / cnt, gSum / cnt, bSum / cnt);
    } catch (_) {
      return fallbackHex;
    }
  }

  function sampleDarkHairHex(img, rx, ry, rw, rh) {
    try {
      const sw = 32;
      const sh = 24;
      const cv = document.createElement("canvas");
      cv.width = sw;
      cv.height = sh;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, rx, ry, Math.max(1, rw), Math.max(1, rh), 0, 0, sw, sh);
      const data = ctx.getImageData(0, 0, sw, sh).data;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let cnt = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum >= 80) continue;
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
        cnt++;
      }
      if (cnt < 6) return "#222938";
      const r = Math.min(52, Math.round(0.5 * (rSum / cnt) + 0.5 * 30));
      const g = Math.min(52, Math.round(0.5 * (gSum / cnt) + 0.5 * 41));
      const b = Math.min(59, Math.round(0.5 * (bSum / cnt) + 0.5 * 59));
      return rgbToHex(r, g, b);
    } catch (_) {
      return "#222938";
    }
  }

  function bakeEquirectFaceCanvas(img, faceBox) {
    const { w: natW, h: natH } = getImgDims(img);
    const box = faceBox || {
      x: natW * 0.22,
      y: natH * 0.12,
      w: natW * 0.56,
      h: Math.min(natH * 0.62, natW * 0.72),
      method: "fallback"
    };

    const cx = box.x + box.w * 0.5;
    const cy = box.y + box.h * 0.42;
    const cropSize = Math.max(box.w * 1.90, box.h * 1.75);
    const halfCrop = cropSize * 0.5;

    // Clamped source crop centered on face + chin
    const sx = clamp(cx - halfCrop, 0, Math.max(0, natW - 1));
    const sy = clamp(cy - halfCrop, 0, Math.max(0, natH - 1));
    const sw = clamp(cx + halfCrop, 1, natW) - sx;
    const sh = clamp(cy + halfCrop, 1, natH) - sy;

    // Sample only dark hair pixels above/around forehead and warm skin tone on cheek
    const hairY = clamp(box.y - box.h * 0.24, 0, Math.max(0, natH - 2));
    const hairH = Math.max(8, Math.min(box.h * 0.34, box.y + box.h * 0.15 - hairY));
    const hairHex = sampleDarkHairHex(
      img,
      clamp(box.x - box.w * 0.15, 0, natW - 2),
      hairY,
      Math.max(8, box.w * 1.3),
      hairH
    );

    const skinHex = sampleRegionHex(
      img,
      clamp(box.x + box.w * 0.28, 0, natW - 2),
      clamp(box.y + box.h * 0.48, 0, natH - 2),
      Math.max(4, box.w * 0.44),
      Math.max(4, box.h * 0.24),
      "#d8b5a0"
    );

    // 1. Paint 512x256 equirectangular anatomical base (skin across front face/jaw, hair on crown & back/sides)
    const outW = 512;
    const outH = 256;
    const outCv = document.createElement("canvas");
    outCv.width = outW;
    outCv.height = outH;
    const outCtx = outCv.getContext("2d");

    outCtx.fillStyle = hairHex;
    outCtx.fillRect(0, 0, outW, outH);

    // Smooth front-face & jaw skin opening (matches bake_all_face_uvs.py)
    const openGrad = outCtx.createRadialGradient(256, 152, 48, 256, 152, 98);
    openGrad.addColorStop(0, skinHex);
    openGrad.addColorStop(0.68, skinHex);
    openGrad.addColorStop(1, hairHex);
    outCtx.fillStyle = openGrad;
    outCtx.beginPath();
    outCtx.ellipse(256, 152, 100, 94, 0, Math.PI, Math.PI * 2);
    outCtx.lineTo(356, 226);
    outCtx.lineTo(156, 226);
    outCtx.closePath();
    outCtx.fill();

    const neckGrad = outCtx.createLinearGradient(0, 200, 0, 232);
    neckGrad.addColorStop(0, "rgba(0,0,0,0)");
    neckGrad.addColorStop(1, skinHex);
    outCtx.fillStyle = neckGrad;
    outCtx.fillRect(0, 200, outW, 32);
    outCtx.fillStyle = skinHex;
    outCtx.fillRect(0, 232, outW, outH - 232);

    // 2. Render cropped face onto intermediate 240x240 transparent canvas with jawline neck-cutout & soft feather
    const tmpSize = 240;
    const tmpCv = document.createElement("canvas");
    tmpCv.width = tmpSize;
    tmpCv.height = tmpSize;
    const tmpCtx = tmpCv.getContext("2d");
    tmpCtx.clearRect(0, 0, tmpSize, tmpSize);

    if (natW > 0 && natH > 0) {
      const destScale = tmpSize / cropSize;
      const dx = (sx - (cx - halfCrop)) * destScale;
      const dy = (sy - (cy - halfCrop)) * destScale;
      const dw = sw * destScale;
      const dh = sh * destScale;
      tmpCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    }

    // Cache invariant 240x240 asymmetric crown-preserving oval + parabolic jawline neck-cutout mask
    const tmpCtx2 = tmpCtx;
    if (!bakeEquirectFaceCanvas._ovalMaskCanvas) {
      const maskCv = document.createElement("canvas");
      maskCv.width = tmpSize;
      maskCv.height = tmpSize;
      const maskCtx = maskCv.getContext("2d");
      const maskData = maskCtx.createImageData(tmpSize, tmpSize);
      const md = maskData.data;
      const destY0 = 22;
      const destH = 192; // covers y=22..214
      const destX0 = 256 - 98;
      const destW = 196;
      for (let py = 0; py < tmpSize; py++) {
        const uvY = destY0 + (py / tmpSize) * destH;
        const tDn = clamp((uvY - 110) / 48, 0, 1);
        const rx = 98 * (1 - 0.5 * (1 - Math.cos(Math.PI * tDn))) + 82 * (0.5 * (1 - Math.cos(Math.PI * tDn)));
        const ry = uvY < 136 ? 114 : 78;
        const ny = (uvY - 136) / ry;
        for (let px = 0; px < tmpSize; px++) {
          const uvX = destX0 + (px / tmpSize) * destW;
          const nx = (uvX - 256) / rx;
          const r = Math.hypot(nx, ny);
          let alpha = 1;
          if (r >= 1.0) {
            alpha = 0;
          } else if (r > 0.78) {
            const t = (r - 0.78) / 0.22;
            alpha = 0.5 * (1 + Math.cos(Math.PI * t));
          }
          const yJaw = 208 - 0.0085 * (uvX - 256) * (uvX - 256);
          if (uvY > yJaw - 5) {
            const jt = clamp((uvY - (yJaw - 5)) / 10, 0, 1);
            alpha *= 0.5 * (1 + Math.cos(Math.PI * jt));
          }
          const p = (py * tmpSize + px) * 4;
          md[p] = 255;
          md[p + 1] = 255;
          md[p + 2] = 255;
          md[p + 3] = Math.round(alpha * 255);
        }
      }
      maskCtx.putImageData(maskData, 0, 0);
      bakeEquirectFaceCanvas._ovalMaskCanvas = maskCv;
    }
    tmpCtx2.globalCompositeOperation = "destination-in";
    tmpCtx2.drawImage(bakeEquirectFaceCanvas._ovalMaskCanvas, 0, 0);
    tmpCtx2.globalCompositeOperation = "source-over";

    // Draw feathered crown-to-jawline face at (256 - 98, 22, 196, 192)
    outCtx.drawImage(tmpCv, 256 - 98, 22, 196, 192);

    return { canvas: outCv, faceBox: box };
  }

  async function detectAndBakeFromImage(img, withDataUrl) {
    const faceBox = await detectFaceBox(img);
    const res = bakeEquirectFaceCanvas(img, faceBox);
    if (withDataUrl) {
      try {
        res.dataUrl = res.canvas.toDataURL("image/jpeg", 0.90);
      } catch (_) {
        res.dataUrl = "";
      }
    }
    return res;
  }

  function detectAndBakeFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("파일을 읽을 수 없습니다."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("이미지 형식이 올바르지 않습니다."));
        img.onload = async () => {
          try {
            const result = await detectAndBakeFromImage(img, true);
            resolve(result);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function buildFaceTextureFromPhoto(photoUrl, fallbackTex, THREE, track) {
    let tex = fallbackTex;
    if (!tex && THREE) {
      const cv = document.createElement("canvas");
      cv.width = 512;
      cv.height = 256;
      tex = new THREE.CanvasTexture(cv);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      if (typeof track === "function") track(tex);
    }
    if (!photoUrl || !tex || !tex.image) return tex;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = async () => {
      try {
        const baked = await detectAndBakeFromImage(img, false);
        const destCv = tex.image;
        if (destCv && typeof destCv.getContext === "function") {
          const ctx = destCv.getContext("2d");
          ctx.clearRect(0, 0, destCv.width, destCv.height);
          ctx.drawImage(baked.canvas, 0, 0, destCv.width, destCv.height);
          tex.needsUpdate = true;
        }
      } catch (_) {}
    };
    img.src = photoUrl;
    return tex;
  }

  window.DILabFaceCrop = {
    detectFaceBox,
    bakeEquirectFaceCanvas,
    detectAndBakeFromImage,
    detectAndBakeFromFile,
    buildFaceTextureFromPhoto
  };
})();

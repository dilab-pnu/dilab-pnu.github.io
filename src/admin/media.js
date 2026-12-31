// Image upload path generation and client-side canvas JPEG compression for #admin.

export function makeUploadPath(prefix, origName) {
  const safeBase = String(origName || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `assets/uploads/${prefix}${Date.now()}_${rand}_${safeBase || "img"}.jpg`;
}

export function compressImageFile(file, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("파일을 읽을 수 없습니다."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("이미지 형식이 올바르지 않습니다."));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        const limit = maxDim || 1500;
        if (w > limit || h > limit) {
          if (w >= h) {
            h = Math.round((h * limit) / w);
            w = limit;
          } else {
            w = Math.round((w * limit) / h);
            h = limit;
          }
        }
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = cv.toDataURL("image/jpeg", quality || 0.88);
        const base64 = dataUrl.split(",")[1];
        const targetPath = makeUploadPath("", file.name);
        resolve({ targetPath, base64, previewUrl: dataUrl });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

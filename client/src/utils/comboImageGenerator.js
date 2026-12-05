const loadCorsImage = (url) =>
  new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

const drawContain = (ctx, img, boxX, boxY, boxW, boxH, fallbackLabel) => {
  if (!img) {
    ctx.fillStyle = "#f1f5f9";
    ctx.beginPath();
    ctx.roundRect(boxX + 14, boxY + 20, boxW - 28, boxH - 40, 14);
    ctx.fill();

    ctx.fillStyle = "#64748b";
    ctx.font = "bold 15px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(fallbackLabel, boxX + boxW / 2, boxY + boxH / 2);
    return;
  }

  const scale = Math.min((boxW - 24) / img.width, (boxH - 24) / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  const x = boxX + (boxW - w) / 2;
  const y = boxY + (boxH - h) / 2;
  ctx.drawImage(img, x, y, w, h);
};

export const generateMergedComboPng = async ({
  inverterImage,
  batteryImage,
  batteryQty = 1,
  discountPercent = 5,
  voltage = 12,
  ahCapacity = 150,
}) => {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 468;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.roundRect(24, 20, 175, 30, 15);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${voltage}V • ${ahCapacity}Ah COMBO`, 111, 40);

  if (discountPercent > 0) {
    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.roundRect(canvas.width - 175, 20, 151, 30, 15);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(`SAVE ${discountPercent}% OFF`, canvas.width - 99, 40);
  }

  const [invImg, batImg] = await Promise.all([
    loadCorsImage(inverterImage),
    loadCorsImage(batteryImage),
  ]);

  drawContain(ctx, invImg, 28, 72, 296, 324, "INVERTER");
  drawContain(ctx, batImg, 396, 72, 296, 324, "BATTERY");

  ctx.fillStyle = "#2563eb";
  ctx.beginPath();
  ctx.arc(360, 234, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("+", 360, 243);

  if (batteryQty > 1) {
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.roundRect(584, 80, 98, 28, 14);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(`${batteryQty}× Batteries`, 633, 99);
  }

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(4, 420, canvas.width - 8, 44);
  ctx.fillStyle = "#475569";
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("AutoHome Batteries • Verified Compatible Backup Combo", 360, 447);

  return canvas.toDataURL("image/jpeg", 0.82);
};

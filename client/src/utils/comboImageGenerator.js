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
    ctx.roundRect(boxX + 16, boxY + 24, boxW - 32, boxH - 48, 16);
    ctx.fill();

    ctx.fillStyle = "#64748b";
    ctx.font = "bold 16px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(fallbackLabel, boxX + boxW / 2, boxY + boxH / 2);
    return;
  }

  const scale = Math.min((boxW - 32) / img.width, (boxH - 32) / img.height);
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
  canvas.width = 800;
  canvas.height = 520;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.roundRect(28, 22, 190, 34, 17);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 14px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${voltage}V • ${ahCapacity}Ah COMBO`, 123, 44);

  if (discountPercent > 0) {
    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.roundRect(canvas.width - 195, 22, 167, 34, 17);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(`SAVE ${discountPercent}% OFF`, canvas.width - 111, 44);
  }

  const [invImg, batImg] = await Promise.all([
    loadCorsImage(inverterImage),
    loadCorsImage(batteryImage),
  ]);

  drawContain(ctx, invImg, 32, 80, 330, 360, "INVERTER");
  drawContain(ctx, batImg, 438, 80, 330, 360, "BATTERY");

  ctx.fillStyle = "#2563eb";
  ctx.beginPath();
  ctx.arc(400, 260, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("+", 400, 270);

  if (batteryQty > 1) {
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.roundRect(650, 90, 108, 32, 16);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(`${batteryQty}× Batteries`, 704, 111);
  }

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(4, 468, canvas.width - 8, 48);
  ctx.fillStyle = "#475569";
  ctx.font = "bold 14px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("AutoHome Batteries • Verified Compatible Backup Combo", 400, 497);

  return canvas.toDataURL("image/png", 0.92);
};

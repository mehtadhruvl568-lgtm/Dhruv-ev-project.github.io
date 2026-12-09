const input = document.getElementById('picture');
const preview = document.getElementById('preview');
const status = document.getElementById('status');
const download = document.getElementById('download');
let outputUrl = '';
let revision = 0;
input.addEventListener('change', async () => {
  const current = ++revision;
  download.disabled = true;
  preview.src = 'portrait.jpg';
  if (outputUrl) URL.revokeObjectURL(outputUrl);
  outputUrl = '';
  const file = input.files[0];
  if (!file) { status.textContent = 'Choose a JPG, PNG or WebP image.'; return; }
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    status.textContent = 'Please choose a JPG, PNG or WebP image.'; return;
  }
  const sourceUrl = URL.createObjectURL(file);
  status.textContent = 'Preparing the square preview…';
  try {
    const image = new Image();
    image.src = sourceUrl;
    await image.decode();
    if (current !== revision) return;
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 640;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 640, 640);
    ctx.drawImage(image, (image.naturalWidth-size)/2, (image.naturalHeight-size)/2, size, size, 0, 0, 640, 640);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (current !== revision) return;
    if (!blob) throw new Error('Conversion failed');
    outputUrl = URL.createObjectURL(blob);
    preview.src = outputUrl;
    download.disabled = false;
    status.textContent = 'Your square photo is ready to download.';
  } catch {
    if (current === revision) status.textContent = 'This picture could not be opened. Try another image.';
  } finally { URL.revokeObjectURL(sourceUrl); }
});
download.addEventListener('click', () => {
  if (!outputUrl) return;
  const link = document.createElement('a');
  link.href = outputUrl;
  link.download = 'portrait.jpg';
  document.body.append(link);
  link.click();
  link.remove();
});
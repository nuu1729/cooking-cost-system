/** サーバーが受け付ける画像の上限（backend の MAX_IMAGE_SIZE と同じ） */
const MAX_UPLOAD_BYTES = 1024 * 1024;

async function draw(file: File, maxLength: number): Promise<HTMLCanvasElement> {
    // スマホの写真は、回転の情報を反映しないと横向きになる
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxLength / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('画像を変換できませんでした');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas;
}

function encode(canvas: HTMLCanvasElement, name: string, type: string, quality?: number): Promise<File> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => (blob ? resolve(new File([blob], name, { type })) : reject(new Error('画像を変換できませんでした'))),
            type,
            quality,
        );
    });
}

/** アイコン用に縮小する。透過を残すため PNG にする */
export async function shrinkIcon(file: File): Promise<File> {
    return encode(await draw(file, 256), 'icon.png', 'image/png');
}

/** ホーム背景用に縮小する。上限を超える場合は画質を下げる */
export async function shrinkBackground(file: File): Promise<File> {
    const canvas = await draw(file, 1600);
    // JPEG は透過できず黒くなるため、背後を白で塗る
    const context = canvas.getContext('2d')!;
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);

    let result = await encode(canvas, 'background.jpg', 'image/jpeg', 0.8);
    for (const quality of [0.6, 0.4]) {
        if (result.size <= MAX_UPLOAD_BYTES) break;
        result = await encode(canvas, 'background.jpg', 'image/jpeg', quality);
    }
    return result;
}

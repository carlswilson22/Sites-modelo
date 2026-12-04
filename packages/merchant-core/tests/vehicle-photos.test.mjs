import test from 'node:test';
import assert from 'node:assert/strict';
import { processVehiclePhotos, validatePhotoFiles } from '../src/utils/vehiclePhotos.js';

test('valida formatos, tamanho e quantidade antes de processar', () => {
  const jpg = { name: 'carro.jpg', type: 'image/jpeg', size: 1000 };
  assert.equal(validatePhotoFiles([jpg], 19), '');
  assert.match(validatePhotoFiles([jpg, jpg], 19), /20 fotos/);
  assert.match(validatePhotoFiles([{ ...jpg, type: 'image/gif' }]), /JPEG, PNG e WebP/);
  assert.match(validatePhotoFiles([{ ...jpg, size: 10 * 1024 * 1024 + 1 }]), /10MB/);
});

test('redimensiona as fotos em ordem e não entrega lote parcial em caso de erro', async () => {
  const canvasSizes = [];
  globalThis.FileReader = class {
    readAsDataURL(file) {
      this.result = file.name;
      queueMicrotask(() => file.name === 'erro.jpg' ? this.onerror() : this.onload());
    }
  };
  globalThis.Image = class {
    width = 2560;
    height = 1280;
    set src(value) { this.value = value; queueMicrotask(() => this.onload()); }
  };
  globalThis.document = { createElement: () => {
    const canvas = { width: 0, height: 0 };
    canvas.getContext = () => ({ fillRect() {}, drawImage(image) { canvas.source = image.value; } });
    canvas.toDataURL = () => { canvasSizes.push([canvas.width, canvas.height]); return `data:image/jpeg;${canvas.source}`; };
    return canvas;
  } };
  const file = name => ({ name, type: 'image/jpeg', size: 100 });
  assert.deepEqual(await processVehiclePhotos([file('a.jpg'), file('b.jpg')]), ['data:image/jpeg;a.jpg', 'data:image/jpeg;b.jpg']);
  assert.deepEqual(canvasSizes, [[1280, 640], [1280, 640]]);
  await assert.rejects(processVehiclePhotos([file('a.jpg'), file('erro.jpg')]), /Falha ao ler erro.jpg/);
  const before = canvasSizes.length;
  await assert.rejects(processVehiclePhotos([file('a.jpg'), file('b.jpg')], 0, () => canvasSizes.length > before), /cancelado/);
  assert.equal(canvasSizes.length, before + 1, 'O lote deve parar após o cancelamento');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { detectDoorAttachment, nextDoorAttachmentSlot } from '../src/services/doorTechnicalFiles.js';

test('one PDF and two photos are the maximum per door', () => {
  assert.equal(nextDoorAttachmentSlot('technical_sheet', []), 1);
  assert.equal(nextDoorAttachmentSlot('technical_sheet', [{ slot: 1 }]), null);
  assert.equal(nextDoorAttachmentSlot('photo', [{ slot: 1 }]), 2);
  assert.equal(nextDoorAttachmentSlot('photo', [{ slot: 1 }, { slot: 2 }]), null);
  assert.equal(nextDoorAttachmentSlot('other', []), null);
});

test('file type comes from bytes rather than the uploaded name', () => {
  assert.equal(detectDoorAttachment('technical_sheet', Buffer.from('%PDF-1.7\n'))?.mime, 'application/pdf');
  assert.equal(detectDoorAttachment('photo', Buffer.from([0xff, 0xd8, 0xff, 0x00]))?.mime, 'image/jpeg');
  assert.equal(detectDoorAttachment('photo', Buffer.from('89504e470d0a1a0a', 'hex'))?.mime, 'image/png');
  assert.equal(detectDoorAttachment('photo', Buffer.from('RIFF0000WEBP'))?.mime, 'image/webp');
  assert.equal(detectDoorAttachment('technical_sheet', Buffer.from('<html>')), null);
  assert.equal(detectDoorAttachment('photo', Buffer.from('%PDF-1.7')), null);
});

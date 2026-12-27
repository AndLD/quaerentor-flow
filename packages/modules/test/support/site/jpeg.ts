/** The bytes of a JPEG that has no picture but a frame header of the given size, after an APP0 segment that the reader has to step over. */
export function jpegOf(width: number, height: number): Buffer {
  return Buffer.from([
    0xff,
    0xd8, // start of image
    0xff,
    0xe0,
    0x00,
    0x04,
    0x4a,
    0x46, // APP0, two bytes of its own
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08, // SOF0: length 11, 8 bits
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    0x01,
    0x01,
    0x11,
    0x00, // one component
    0xff,
    0xd9 // end of image
  ])
}

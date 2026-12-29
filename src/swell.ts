// Directions, deep-water wavelengths, amplitude, initial phase and crest sharpness.
// The same dispersion relation drives the displaced sea and the motion of the boat.
export const swells = [
  [0.18, 12.9, 0.095, 0.81, 0.48],
  [-0.77, 9.44, 0.067, 0.18, 0.55],
  [1.57, 6.12, 0.046, -1.02, 0.46],
  [0.36, 4.05, 0.032, 0.57, 0.64],
  [-0.28, 2.27, 0.019, 3.24, 0.66],
  [-1.87, 1.56, 0.012, 1.4, 0.48],
  [0.18, 0.97, 0.009, 0.14, 0.43],
  [1.12, 0.72, 0.006, 0.32, 0.61],
].map(([angle, wavelength, height, phase, sharp]) => {
  const k = (2 * Math.PI) / wavelength;
  return { x: Math.sin(angle), z: Math.cos(angle), k, height, phase, sharp, speed: Math.sqrt(9.81 * k) };
});
export function heightAt(x: number, z: number, t: number) {
  let h = 0;
  for (const w of swells) h += w.height * Math.sin((x * w.x + z * w.z) * w.k + w.phase - t * w.speed);
  return h * 0.71;
}

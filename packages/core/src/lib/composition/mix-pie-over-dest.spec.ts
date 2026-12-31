import {
  coatFormShade,
  isEyeTissue,
  isMarkingOverlayLayer,
  isPieOverlayLayer,
  isWhiteOverlayLayer,
  liftPieWhite,
  mixPieOverDest,
  whiteMixProfile,
} from './mix-pie-over-dest.js';

function px(r: number, g: number, b: number, a: number): Uint8ClampedArray {
  return new Uint8ClampedArray([r, g, b, a]);
}

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('mixPieOverDest', () => {
  it('recognises pie and face-marking white overlays', () => {
    expect(isPieOverlayLayer('pie')).toBe(true);
    expect(isPieOverlayLayer('pie-foal')).toBe(true);
    expect(isPieOverlayLayer('pie-paint-horse')).toBe(true);
    expect(isMarkingOverlayLayer('markings')).toBe(true);
    expect(isMarkingOverlayLayer('markings-foal')).toBe(true);
    expect(isMarkingOverlayLayer('markings-lusitano')).toBe(true);
    expect(isMarkingOverlayLayer('markings-arabian')).toBe(true);
    expect(isMarkingOverlayLayer('markings-selle-francais')).toBe(true);
    expect(isMarkingOverlayLayer('markings-paint-horse')).toBe(true);
    expect(isMarkingOverlayLayer('markings-friesian')).toBe(true);
    expect(isWhiteOverlayLayer('pie')).toBe(true);
    expect(isWhiteOverlayLayer('markings')).toBe(true);
    expect(isWhiteOverlayLayer('coat')).toBe(false);
  });

  it('treats only the Christmas snowflakes layer as a white marking', () => {
    expect(isWhiteOverlayLayer('christmas-snowflakes-selle-francais')).toBe(
      true,
    );
    expect(isWhiteOverlayLayer('christmas-stars-selle-francais')).toBe(false);
    expect(isWhiteOverlayLayer('christmas-bow-selle-francais')).toBe(false);
  });

  it('maps face-marking whites onto tobiano clay', () => {
    const pie = liftPieWhite(209, 205, 199);
    const marking = liftPieWhite(242, 235, 228);
    expect(Math.abs(luma(...pie) - luma(...marking))).toBeLessThan(12);
    expect(marking[0]).toBeLessThan(235);
    expect(pie[0]).toBeGreaterThanOrEqual(pie[1]);
    expect(marking[0]).toBeGreaterThanOrEqual(marking[1]);
  });

  it('maps Standard-OC bald paper white onto the same clay as pie', () => {
    const pie = liftPieWhite(209, 205, 199);
    const bald = liftPieWhite(247, 244, 236);
    expect(isEyeTissue(247, 244, 236)).toBe(false);
    expect(Math.abs(luma(...pie) - luma(...bald))).toBeLessThan(12);
    expect(bald[0]).toBeLessThan(235);
  });

  it('preserves glass-eye blue iris instead of washing to clay white', () => {
    expect(isEyeTissue(96, 118, 168)).toBe(true);
    const [r, g, b] = liftPieWhite(96, 118, 168);
    expect(b - Math.max(r, g)).toBeGreaterThan(5);
    expect(r).toBe(96);
    expect(g).toBe(118);
    expect(b).toBe(168);
  });

  it('preserves dark bald-face lash ink above the pupil floor', () => {
    expect(isEyeTissue(62, 58, 59)).toBe(true);
    expect(liftPieWhite(62, 58, 59)).toEqual([62, 58, 59]);
  });

  it('preserves rosy hoof horn instead of grading it to clay white', () => {
    expect(isEyeTissue(236, 208, 192)).toBe(true);
    expect(liftPieWhite(236, 208, 192)).toEqual([236, 208, 192]);
    expect(isEyeTissue(198, 162, 148)).toBe(true);
    expect(liftPieWhite(198, 162, 148)).toEqual([198, 162, 148]);
  });

  it('preserves rosy muzzle skin on white face markings', () => {
    expect(isEyeTissue(220, 178, 168)).toBe(true);
    expect(liftPieWhite(220, 178, 168)).toEqual([220, 178, 168]);
    expect(isEyeTissue(236, 200, 188)).toBe(true);
    expect(liftPieWhite(236, 200, 188)).toEqual([236, 200, 188]);
  });

  it('keeps paint horse pie on stocking white, brighter than clay', () => {
    expect(whiteMixProfile('pie-paint-horse')).toBe('stocking');
    expect(whiteMixProfile('markings-paint-horse')).toBe('stocking');
    expect(whiteMixProfile('pie')).toBe('clay');
    const stocking = liftPieWhite(236, 230, 222, 'stocking');
    const clay = liftPieWhite(236, 230, 222, 'clay');
    expect(luma(...stocking)).toBeGreaterThan(luma(...clay) + 20);
    expect(stocking[0]).toBeGreaterThanOrEqual(240);
    const bakedGray = liftPieWhite(110, 106, 102, 'stocking');
    expect(luma(...bakedGray)).toBeGreaterThan(190);
    expect(bakedGray[0] - bakedGray[2]).toBeGreaterThan(8);
    const dest = px(120, 64, 32, 255);
    const src = px(236, 230, 222, 255);
    mixPieOverDest(dest, src, 'stocking');
    expect(luma(dest[0], dest[1], dest[2])).toBeGreaterThan(160);
    const lit = px(230, 210, 190, 255);
    mixPieOverDest(lit, px(236, 230, 222, 255), 'stocking');
    expect(luma(lit[0], lit[1], lit[2])).toBeGreaterThan(
      luma(dest[0], dest[1], dest[2]),
    );
  });

  it('keeps shade/light separation on pie-matched whites', () => {
    const shade = liftPieWhite(176, 172, 166);
    const lit = liftPieWhite(238, 232, 224);
    expect(luma(...lit) - luma(...shade)).toBeGreaterThan(14);
  });

  it('shades white with darker coat form more than with light coat', () => {
    expect(coatFormShade(40, 24, 16)).toBeLessThan(
      coatFormShade(200, 180, 150),
    );
  });

  it('mixes white pie into black dest as opaque midtone, not a glass rim', () => {
    const dest = px(0, 0, 0, 255);
    const src = px(255, 255, 255, 128);
    mixPieOverDest(dest, src);
    const [lr, lg, lb] = liftPieWhite(255, 255, 255);
    const shade = coatFormShade(0, 0, 0);
    expect(dest[0]).toBe(Math.round((lr * shade * 128) / 255));
    expect(dest[1]).toBe(Math.round((lg * shade * 128) / 255));
    expect(dest[2]).toBe(Math.round((lb * shade * 128) / 255));
    expect(dest[3]).toBe(255);
  });

  it('applies coat form so white over bay is darker than flat graded white', () => {
    const dest = px(120, 64, 32, 255);
    const src = px(216, 213, 206, 255);
    const [wr, wg, wb] = liftPieWhite(216, 213, 206);
    mixPieOverDest(dest, src);
    expect(dest[0]).toBeLessThan(wr);
    expect(dest[1]).toBeLessThan(wg);
    expect(dest[2]).toBeLessThan(wb);
    expect(dest[3]).toBe(255);
  });

  it('source-overs onto empty dest so the checkerboard can show through', () => {
    const dest = px(0, 0, 0, 0);
    const src = px(252, 248, 241, 128);
    mixPieOverDest(dest, src);
    const [lr, lg, lb] = liftPieWhite(252, 248, 241);
    expect(dest[0]).toBe(lr);
    expect(dest[1]).toBe(lg);
    expect(dest[2]).toBe(lb);
    expect(dest[3]).toBe(128);
  });
});

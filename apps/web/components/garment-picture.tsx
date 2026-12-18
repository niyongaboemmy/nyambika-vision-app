/** A garment's picture in a list: worn by a model where there is one, else cut out on a plain tile. */
export function GarmentPicture({ worn, cutout, image, eager = false, pad = "p-4 lg:p-6" }: { worn?: string | null; cutout?: string | null; image?: string | null; eager?: boolean; pad?: string }) {
  const load = { loading: eager ? "eager" : "lazy", decoding: "async" } as const;
  const move = "transition-transform duration-700 lg:group-hover:scale-[1.04]";
  const plain = cutout ? <img src={cutout} alt="" {...load} className={`size-full object-contain drop-shadow-[0_12px_14px_rgb(60_35_20/0.18)] ${pad} ${move}`} /> : image ? <img src={image} alt="" {...load} className={`size-full object-cover ${move}`} /> : null;
  if (!worn) return plain;
  return (
    <>
      <img src={worn} alt="" {...load} className={`size-full object-cover object-top ${move}`} />
      {cutout && <span aria-hidden className="absolute inset-0 hidden bg-[var(--surface-2)] opacity-0 transition-opacity duration-500 group-hover:opacity-100 lg:block">{plain}</span>}
    </>
  );
}

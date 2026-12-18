import { Skel } from "@/components/kit-static";

/** Garment page: gallery and details, same boxes as the page so nothing jumps. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="relative mx-auto min-h-dvh w-full max-w-[480px] overflow-hidden bg-ink px-4 pt-20 md:max-w-[760px] lg:grid lg:max-w-[1280px] lg:grid-cols-12 lg:content-start lg:gap-12 lg:bg-transparent lg:px-8 lg:pt-24">
      <Skel className="aspect-[4/5] w-full rounded-[28px] lg:col-span-7 lg:aspect-auto lg:h-[min(72dvh,760px)]" />
      <div className="space-y-4 pt-5 lg:col-span-5 lg:pt-2">
        <Skel className="h-9 w-3/4 rounded-full lg:h-12" />
        <Skel className="h-7 w-32 rounded-full" />
        <Skel className="h-20 w-full" />
        <div className="flex gap-3"><Skel className="size-10 rounded-full" /><Skel className="size-10 rounded-full" /></div>
        <Skel className="h-12 w-full" />
        <div className="grid grid-cols-2 gap-2"><Skel className="h-12" /><Skel className="h-12" /></div>
      </div>
    </div>
  );
}

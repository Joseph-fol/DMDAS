import Image from "next/image";
import Link from "next/link";
import ThemeToggle from "@/components/portal/ThemeToggle";

function BackgroundRings() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="absolute left-1/2 top-1/2 h-[42rem] w-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#f6afbf]/55 dark:border-neutral-800/80 sm:h-[58rem] sm:w-[58rem]" />
      <div className="absolute left-1/2 top-1/2 h-[32rem] w-[32rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#f6a4b7]/65 dark:border-neutral-800 sm:h-[44rem] sm:w-[44rem]" />
      <div className="absolute left-1/2 top-1/2 h-[23rem] w-[23rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#f68fa8]/70 dark:border-rose-950/80 sm:h-[32rem] sm:w-[32rem]" />
      <div className="absolute left-1/2 top-1/2 h-[15rem] w-[15rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#f77c98]/75 dark:border-rose-900/70 sm:h-[22rem] sm:w-[22rem]" />
      <span className="absolute left-[13%] top-[17%] h-3.5 w-3.5 rounded-full bg-[#f53d5d]" />
      <span className="absolute right-[10%] top-[25%] h-5 w-5 rounded-full bg-[#f4657d]" />
      <span className="absolute bottom-[29%] right-[14%] h-3 w-3 rounded-full bg-[#f53d5d]" />
      <span className="absolute bottom-[18%] left-[12%] h-4 w-4 rounded-full bg-[#f53d5d]" />
    </div>
  );
}

function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/dmdas-logo.png"
      alt="DMDAS - Digital Manual Distribution and Accountability System"
      width={430}
      height={430}
      priority
      className={`h-auto object-contain ${className}`}
    />
  );
}

function PhonePreview() {
  return (
    <div className="relative z-10 w-[17.5rem] rounded-[2.4rem] border-[0.55rem] border-[#160b0f] bg-white p-2 shadow-[0_1.5rem_3rem_rgba(80,28,47,0.2)] sm:w-[18rem]">
      <div className="absolute left-1/2 top-2 z-20 h-5 w-20 -translate-x-1/2 rounded-full bg-[#160b0f]" />
      <div className="overflow-hidden rounded-[1.7rem] bg-[#fffafb]">
        <div className="flex h-16 items-center bg-[#371a26] px-5 pt-2 text-lg font-black tracking-[0.08em] text-white">
          DMDAS
        </div>
        <div className="px-6 pb-10 pt-7">
          <p className="text-2xl font-black text-[#3d1a27]">Welcome back</p>
          <p className="mt-1 text-xs text-[#795965]">Sign in with your matric number</p>
          <p className="mt-6 text-[0.65rem] font-bold tracking-wide text-[#3d1a27]">MATRIC NUMBER</p>
          <div className="mt-1 h-10 rounded-xl bg-[#fbe4eb] px-3 py-3 text-xs text-[#795965]">
            Enter matric number
          </div>
          <p className="mt-4 text-[0.65rem] font-bold tracking-wide text-[#3d1a27]">PIN</p>
          <div className="mt-1 h-10 rounded-xl bg-[#fbe4eb] px-3 py-3 text-xs text-[#795965]">••••</div>
          <div className="mt-9 flex h-12 items-center justify-center rounded-full bg-gradient-to-r from-[#fb6c83] to-[#f6395b] text-sm font-black text-[#371a26]">
            Log in
          </div>
          <p className="mt-7 text-center text-xs text-[#795965]">New student?</p>
          <p className="mt-1 text-center text-xs font-bold text-[#3d1a27] underline">Sign up</p>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#fff8fa] text-[#3d1a27] dark:bg-black dark:text-white">
      <BackgroundRings />

      <header className="relative z-20 mx-auto flex w-full max-w-[90rem] items-center justify-between px-6 pt-4 sm:px-12 lg:px-20">
        {/* <Link
          href="/help"
          className="text-xs font-semibold text-[#795965] hover:text-[#E1193E] dark:text-zinc-400 dark:hover:text-white sm:text-sm"
        >
          Support &amp; FAQ
        </Link> */}
        <ThemeToggle />
      </header>

      <section className="relative z-10 mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-[90rem] items-center overflow-hidden px-6 py-4 sm:px-12 sm:py-6 lg:px-20 lg:py-8">
        <div className="grid w-full min-w-0 items-center gap-8 lg:grid-cols-[1fr_0.95fr] lg:gap-16">
          <div className="flex flex-col items-center text-center py-5 lg:items-start lg:text-left">
            <BrandLogo className="w-48 sm:w-56 lg:w-44" />

            <div className="mt-6 sm:mt-8 lg:mt-10">
              <h1 className="max-w-[35rem] text-3xl font-black leading-[0.98] tracking-[-0.04em] sm:text-6xl lg:text-[4.4rem]">
                <span className="block text-[#351923] pb-3 dark:text-white">Pay online.</span>
                <span className="block text-[#f43c5d]">Collect with proof.</span>
              </h1>
              <p className="mt-4 text-base text-[#795965] dark:text-zinc-400 sm:mt-6 sm:text-xl">
                Buy, track and collect your course manuals securely.
              </p>
            </div>

            <div className="mt-3 flex w-full max-w-[27rem] flex-col gap-3 sm:mt-9 sm:flex-row sm:gap-4 lg:max-w-[27rem]">
              <Link
                href="/signin"
                className="inline-flex min-h-[5rem] flex-1 items-center justify-center rounded-md bg-gradient-to-r from-[#fb6c83] to-[#f6395b] px-6 py-5 text-xl font-black text-white shadow-sm transition hover:brightness-105 sm:min-h-[5.5rem] sm:py-6 lg:min-h-[5rem] lg:py-5"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[5rem] flex-1 items-center justify-center rounded-md border-[3px] border-[#765963] bg-transparent px-6 py-5 text-xl font-black text-[#371a26] transition hover:bg-white/60 dark:border-neutral-700 dark:text-white dark:hover:bg-neutral-900 sm:min-h-[5.5rem] sm:py-6 lg:min-h-[5rem] lg:py-5"
              >
                Sign up
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#381E25]/80 dark:text-zinc-400 sm:text-sm">
              <Link href="/help" className="underline-offset-4 hover:text-[#E1193E] hover:underline">
                FAQ &amp; Feedback
              </Link>
              <Link href="/terms" className="underline-offset-4 hover:text-[#E1193E] hover:underline">
                Terms
              </Link>
              <Link href="/privacy" className="underline-offset-4 hover:text-[#E1193E] hover:underline">
                Privacy
              </Link>
            </div>
          </div>

          <div className="relative hidden min-h-[30rem] items-center justify-center lg:flex lg:min-h-[42rem]">
            <div className="absolute left-1/2 top-1/2 h-[25rem] w-[25rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f8dce4]/35 blur-3xl sm:h-[35rem] sm:w-[35rem]" />
            <PhonePreview />
          </div>
        </div>
      </section>
    </main>
  );
}

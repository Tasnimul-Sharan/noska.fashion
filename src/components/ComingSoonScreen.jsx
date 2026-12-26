import { motion } from "framer-motion";
import Head from "next/head";
import Image from "next/image";
import { BrandLogo } from "@/components/BrandLogo";
import { easeOut } from "@/lib/motion";

export function ComingSoonScreen() {
  return (
    <>
      <Head>
        <title>Noska | Noska Street Coming Soon</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <main className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#231f20] px-6 text-[#fbfaf8] select-none">
        {/* Subtle center-only warm editorial glow; keeps top band pure #231f20 for seamless Noska logo blend */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-25 blur-[115px] sm:h-[480px] sm:w-[660px]"
          style={{
            background:
              "radial-gradient(circle, rgba(230, 184, 79, 0.22) 0%, rgba(143, 38, 55, 0.12) 48%, rgba(35, 31, 32, 0) 75%)",
          }}
        />

        {/* Top-Middle Main Noska Brand Logo */}
        <motion.header
          className="relative z-10 flex w-full items-center justify-center pt-8 sm:pt-11"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: easeOut }}
        >
          <BrandLogo priority size="footer" />
        </motion.header>

        {/* Center: [Noska Street Logo] + Coming Soon */}
        <section className="relative z-10 flex flex-1 flex-col items-center justify-center py-12 text-center">
          <motion.div
            className="flex flex-col items-center gap-6 sm:gap-8"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.15, ease: easeOut }}
          >
            <span
              aria-hidden="true"
              className="h-px w-16 bg-gradient-to-r from-transparent via-[#e6b84f]/75 to-transparent sm:w-24"
            />

            <div className="flex flex-col items-center gap-4 sm:gap-6">
              <Image
                src="/noska-street-logo-light.png"
                alt="Noska Street"
                width={1445}
                height={353}
                priority
                sizes="(min-width: 1024px) 34rem, (min-width: 640px) 28rem, 17rem"
                className="block h-auto w-72 object-contain sm:w-[27rem] md:w-[32rem] lg:w-[35rem]"
              />

              <h1
                className="text-2xl font-normal tracking-[0.18em] text-[#e6dfd5] uppercase sm:text-3xl md:text-4xl"
                style={{
                  fontFamily: 'Georgia, "Times New Roman", Times, serif',
                }}
              >
                Coming Soon
              </h1>
            </div>

            <span
              aria-hidden="true"
              className="h-px w-16 bg-gradient-to-r from-transparent via-[#e6b84f]/75 to-transparent sm:w-24"
            />
          </motion.div>
        </section>

        {/* Symmetric bottom spacer so the center lockup sits at true optical center */}
        <div
          aria-hidden="true"
          className="h-12 pb-8 sm:h-14 sm:pb-11"
        />
      </main>
    </>
  );
}

import Activation from "@/components/Activation";
export const metadata={title:"Activation du compte | IF Sigorta",robots:{index:false,follow:false}};
export default function Page(){
  return <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 text-slate-900">
    <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-sm">
      <p className="mb-5 font-bold tracking-wide text-blue-800">IF SIGORTA</p>
      <h1 className="mb-3 text-2xl font-bold">Activation du compte</h1>
      <Activation />
    </section>
  </main>;
}

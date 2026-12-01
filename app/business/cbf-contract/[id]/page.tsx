import { redirect } from 'next/navigation'

// The contract page moved to the Investors menu; old addresses still work
export default async function OldCbfContractPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/investors/contract/${(await params).id}`)
}

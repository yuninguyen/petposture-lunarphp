import RequestReturnPage from "@/components/RequestReturnPage";

export const metadata = {
    title: "Request a Return",
    description: "Start a return for your PetPosture order by entering your order number and email.",
    // SHOP-HIDDEN: the shop is hidden, so keep these out of the index until it opens; remove this robots line then.
    robots: { index: false, follow: true },
};

export default function Page() {
    return <RequestReturnPage />;
}

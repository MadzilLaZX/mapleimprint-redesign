import { CheckoutClient } from "@/components/checkout/CheckoutClient";
import { isCheckoutDisabled } from "@/lib/checkout/checkoutKillSwitch";

export default function CheckoutPage() {
  return <CheckoutClient checkoutDisabled={isCheckoutDisabled()} />;
}

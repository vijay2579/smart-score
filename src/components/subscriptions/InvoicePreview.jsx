import { formatInvoiceAmount } from "../../utils/currency";
import { formatDate } from "../../utils/date";
import "../../styles/component/InvoicePreview.scss";

function AmountCell({ amount, currency, bold = false, accent = false, negative = false, savings = false }) {
  const formatted = formatInvoiceAmount(negative ? -Math.abs(amount) : amount, currency);
  return (
    <span
      className={`invoice-preview__amount${bold ? " invoice-preview__amount--bold" : ""}${
        accent ? " invoice-preview__amount--accent" : ""
      }${negative && savings ? " invoice-preview__amount--savings" : negative ? " invoice-preview__amount--negative" : ""}`}
    >
      {formatted}
    </span>
  );
}

export default function InvoicePreview({ invoice }) {
  return (
    <article className="invoice-preview">
      <header className="invoice-preview__head">
        <div>
          <h2 className="invoice-preview__brand">{invoice.seller.name}</h2>
          <p className="invoice-preview__tagline">{invoice.seller.tagline}</p>
        </div>
        <div className="invoice-preview__head-right">
          <p className="invoice-preview__doc-title">Tax invoice</p>
          <p className="invoice-preview__doc-date">{formatDate(invoice.invoiceDate)}</p>
          {invoice.status === "Paid" && <span className="invoice-preview__paid">Paid</span>}
        </div>
      </header>

      <div className="invoice-preview__meta">
        <div className="invoice-preview__chip">
          <span className="invoice-preview__chip-label">Invoice no.</span>
          <span className="invoice-preview__chip-value">{invoice.invoiceNumber}</span>
        </div>
        <div className="invoice-preview__chip">
          <span className="invoice-preview__chip-label">Type</span>
          <span className="invoice-preview__chip-value">{invoice.typeLabel}</span>
        </div>
        <div className="invoice-preview__chip">
          <span className="invoice-preview__chip-label">Status</span>
          <span className="invoice-preview__chip-value">{invoice.status}</span>
        </div>
        <div className="invoice-preview__chip">
          <span className="invoice-preview__chip-label">Currency</span>
          <span className="invoice-preview__chip-value">{invoice.currency}</span>
        </div>
      </div>

      <div className="invoice-preview__blocks">
        <section className="invoice-preview__block">
          <h3 className="invoice-preview__block-title">Bill to</h3>
          <p className="invoice-preview__block-primary">{invoice.customer.name}</p>
          {invoice.customer.email && <p>{invoice.customer.email}</p>}
          {invoice.customer.phone && <p>{invoice.customer.phone}</p>}
        </section>
        <section className="invoice-preview__block">
          <h3 className="invoice-preview__block-title">Payment</h3>
          <p className="invoice-preview__block-primary">{invoice.paymentMethod}</p>
          {invoice.gatewayOrderId && <p>Order: {invoice.gatewayOrderId}</p>}
          {invoice.gatewayPaymentId && <p>Payment: {invoice.gatewayPaymentId}</p>}
          <p>Ref: {invoice.orderId}</p>
        </section>
      </div>

      <div className="invoice-preview__table-wrap">
        <table className="invoice-preview__table">
          <colgroup>
            <col className="invoice-preview__col-desc" />
            <col className="invoice-preview__col-qty" />
            <col className="invoice-preview__col-rate" />
            <col className="invoice-preview__col-amount" />
          </colgroup>
          <thead>
            <tr>
              <th>Description</th>
              <th>Qty</th>
              <th>Rate</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lineItems.map((item, index) => (
              <tr key={`${item.description}-${index}`} className={index % 2 === 0 ? "invoice-preview__row--alt" : ""}>
                <td>
                  <span className="invoice-preview__desc-code">{item.description}</span>
                  {item.descriptionSub && (
                    <span className="invoice-preview__desc-sub">{item.descriptionSub}</span>
                  )}
                </td>
                <td>{item.quantity}</td>
                <td>
                  <AmountCell amount={item.unitPrice} currency={invoice.currency} />
                </td>
                <td>
                  <AmountCell amount={item.amount} currency={invoice.currency} bold />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} />
              <td className="invoice-preview__total-label">Subtotal</td>
              <td>
                <AmountCell amount={invoice.subtotal} currency={invoice.currency} />
              </td>
            </tr>
            {invoice.discountAmount > 0 && (
              <tr>
                <td colSpan={2} />
                <td className="invoice-preview__total-label">{invoice.discountLabel ?? "Discount"}</td>
                <td>
                  <AmountCell amount={invoice.discountAmount} currency={invoice.currency} negative savings />
                </td>
              </tr>
            )}
            <tr className="invoice-preview__row--paid">
              <td colSpan={2} />
              <td className="invoice-preview__total-label invoice-preview__total-label--paid">Amount paid</td>
              <td>
                <AmountCell amount={invoice.total} currency={invoice.currency} bold accent />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <footer className="invoice-preview__foot">
        <p>Inclusive of applicable taxes · Computer-generated invoice · No signature required</p>
        <p>Billing support: {invoice.seller.supportEmail}</p>
      </footer>
    </article>
  );
}

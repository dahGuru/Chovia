# CHOVIA UI Pattern Registry

## Wallet screens

### Customer Wallet

File: `apps/mobile/customer/app/profile/wallet.tsx`
Last updated: 2026-12-02

| Property          | Class                                                                              |
| ----------------- | ---------------------------------------------------------------------------------- |
| Background        | `bg-chovia-background`                                                             |
| Card background   | `bg-chovia-card`                                                                   |
| Card border       | `border-chovia-border`                                                             |
| Card radius       | `rounded-[16px]`                                                                   |
| Hero background   | `bg-chovia-green`                                                                  |
| Text — primary    | `text-chovia-deep`                                                                 |
| Text — secondary  | `text-chovia-muted`                                                                |
| Text — accent     | `text-chovia-green`                                                                |
| Spacing           | `px-5`, `p-4`, `gap-4`                                                             |
| Interactive state | disabled actions use `disabled` props; selected account uses `border-chovia-green` |
| Shadow            | none                                                                               |
| Accent usage      | `bg-chovia-green` for balance and primary actions                                  |

**Pattern notes:** Use the mobile app's existing background, card, border, and text tokens. Keep cash refunds clearly distinct from nonwithdrawable bonuses and promotional balances. Keep withdrawal status and account verification visible in the same card as the related action.

### Rider Wallet

File: `apps/mobile/rider/app/profile/wallet.tsx`
Last updated: 2026-12-02

| Property          | Class                                                                              |
| ----------------- | ---------------------------------------------------------------------------------- |
| Background        | `bg-chovia-background`                                                             |
| Card background   | `bg-chovia-card`                                                                   |
| Card border       | `border-chovia-border`                                                             |
| Card radius       | `rounded-[16px]`                                                                   |
| Hero background   | `bg-chovia-green`                                                                  |
| Text — primary    | `text-chovia-deep`                                                                 |
| Text — secondary  | `text-chovia-muted`                                                                |
| Text — accent     | `text-chovia-green`                                                                |
| Spacing           | `px-5`, `p-4`, `gap-4`                                                             |
| Interactive state | disabled actions use `disabled` props; selected account uses `border-chovia-green` |
| Shadow            | none                                                                               |
| Accent usage      | `bg-chovia-green` for balance and primary actions                                  |

**Pattern notes:** Separate total, pending, available, reserved, and withdrawn earnings. Only the server's available balance enables withdrawal. Bank-account values stay masked in the interface.

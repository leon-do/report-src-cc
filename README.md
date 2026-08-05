# Instructions

Use `transactions.csv` to calculate 3 report functions

`realizedGainLoss(transactions.csv)` returns `/expected/realized_gain_loss.csv`

`unrealizedGainLoss(transactions.csv)` returns `/expected/unrealized_gain_loss.csv`

`costBasis(transactions.csv)` returns `/expected/cost_basis.csv`

use `/expected/report.xlsx` as an example.

## Realized Gain Loss

```bash
node realizedGainLoss.js transactions.csv
```

```csv
Lot,Tx ID,Date,From,To,Direction,Chain,Amount,Cost,Selling Price,Realized Gain/Loss
1,CANTON.#4334162-1,2026-07-14,MysticProvider,Our Validator,outbound,CC,89.71750147,0.1328119101,0.1325270968,-0.0255527364
1,CANTON.#4334162-1,2026-07-14,MysticProvider,Our Validator,outbound,CC,1960.62572353,0.1328119101,0.132115223,-1.3659424865
2,CANTON.#4334138-1,2026-07-14,MysticProvider,Our Validator,outbound,CC,92.60081076,0.1328282107,0.132115223,-0.0660232321
3,CANTON.#4333821-1,2026-07-14,MysticProvider,Our Validator,outbound,CC,46.77346571,0.1325808295,0.132115223,-0.0217780269
,,,,,,,,,,-1.4792964818
```

## Unrealized Gain Loss

```bash
node unrealizedGainLoss.js transactions.csv
```

```csv
Lot,Tx ID,Date,From,To,Direction,Chain,Amount,Cost ,FMV per CC,Unrealized Gain/Loss
3,CANTON.#4333821-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,9.56952165,0.1325808295,0.14,0.0709979128
4,CANTON.#4333675-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,2606.948533,0.1325304261,0.14,19.47279462
5,CANTON.#4333402-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,108.5989231,0.132598,0.14,0.803849234
6,CANTON.#4332548-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,95.15309226,0.132628375,0.14,0.7014329164
7,CANTON.#4332524-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,1905.345686,0.1326006099,0.14,14.09839604
8,CANTON.#4332204-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,1569.820472,0.132473747,0.14,11.81486608
,,,,,,,,,,46.9623368032
```

## Cost Basis

```bash
node costBasis.js transactions.csv
```

```csv
Lot,Tx ID,Date,From,To,Direction,Chain,Cost Basis
3,CANTON.#4333821-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,1.2687351182
4,CANTON.#4333675-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,345.5
5,CANTON.#4333402-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,14.4
6,CANTON.#4332548-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,12.62
7,CANTON.#4332524-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,252.65
8,CANTON.#4332204-1,2026-07-14,MysticProvider,Our Validator,inbound,CC,207.96
,,,,,,,834.3987351182
```

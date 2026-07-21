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
Date,From,To,Direction,Chain,Amount,Cost,Selling Price,Realized Gain/Loss
2026-07-14,MysticProvider,Our Validator,outbound,CC,89.71750147,0.1328119101,0.1325270968,-0.0255527377
2026-07-14,MysticProvider,Our Validator,outbound,CC,1960.62572353,0.1328119101,0.132115223,-1.3659426495
2026-07-14,MysticProvider,Our Validator,outbound,CC,92.60081076,0.1328282107,0.132115223,-0.0660232391
2026-07-14,MysticProvider,Our Validator,outbound,CC,46.77346571,0.1325808295,0.132115223,-0.0217780297
,,,,,,,,-1.4792966559
```

## Unrealized Gain Loss

```bash
node unrealizedGainLoss.js transactions.csv
```

```csv
Date,From,To,Direction,Chain,Amount,Cost ,FMV per CC,Unrealized Gain/Loss
2026-07-14,MysticProvider,Our Validator,inbound,CC,9.569521301,0.1325808295,0.14,0.0709979102
2026-07-14,MysticProvider,Our Validator,inbound,CC,2606.948533,0.1325304262,0.14,19.47279459
2026-07-14,MysticProvider,Our Validator,inbound,CC,108.5989231,0.132598,0.14,0.8038492285
2026-07-14,MysticProvider,Our Validator,inbound,CC,95.15309226,0.132628375,0.14,0.701432916
2026-07-14,MysticProvider,Our Validator,inbound,CC,1905.345686,0.1326006099,0.14,14.09839609
2026-07-14,MysticProvider,Our Validator,inbound,CC,1569.820472,0.132473747,0.14,11.8148661
,,,,,,,,46.96233683
```

## Cost Basis

```bash
node costBasis.js transactions.csv
```

```csv
Date,From,To,Direction,Chain,Cost Basis
2026-07-14,MysticProvider,Our Validator,inbound,CC,1.2687351183
2026-07-14,MysticProvider,Our Validator,inbound,CC,345.50000016
2026-07-14,MysticProvider,Our Validator,inbound,CC,14.4000000052
2026-07-14,MysticProvider,Our Validator,inbound,CC,12.6200000027
2026-07-14,MysticProvider,Our Validator,inbound,CC,252.6500000339
2026-07-14,MysticProvider,Our Validator,inbound,CC,207.9600000431
,,,,,834.3987353632
```

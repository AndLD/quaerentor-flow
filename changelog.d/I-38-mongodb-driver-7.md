Security: The process of `0.1.1` (`packages/bot`) uses the MongoDB driver 7.10.1 instead of 6.22.0, which `npm audit` reports as critical (a false DNS
answer could send the database's traffic elsewhere with a `mongodb+srv://` address). It now needs MongoDB 4.4 or later. A `MONGODB_URI` that holds
`useNewUrlParser` or `useUnifiedTopology` still starts it: the two options, which did nothing, are left out before the driver reads the address.

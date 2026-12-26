# Changelog

## [1.3.2](https://github.com/tmnrtn/simple-cash-flow/compare/v1.3.1...v1.3.2) (2026-12-26)


### Bug Fixes

* **security:** resolve 30 Dependabot alerts ([#62](https://github.com/tmnrtn/simple-cash-flow/issues/62)) ([520f171](https://github.com/tmnrtn/simple-cash-flow/commit/520f171508b0ea3715df25b9ff19b3dea2d1af3a))
* **sonar:** resolve 2 SonarQube issues ([#64](https://github.com/tmnrtn/simple-cash-flow/issues/64)) ([9650768](https://github.com/tmnrtn/simple-cash-flow/commit/9650768401fcec7d284a17585d12cf3b58eae11b))

## [1.3.1](https://github.com/tmnrtn/simple-cash-flow/compare/v1.3.0...v1.3.1) (2026-12-12)


### Bug Fixes

* **api:** dashboard 500 when two balances share the latest date ([c43719c](https://github.com/tmnrtn/simple-cash-flow/commit/c43719c70c9926fa0ba7caf69adbdab6b6a2d754))
* **api:** dates shift a day when the API runs ahead of UTC ([1ae5275](https://github.com/tmnrtn/simple-cash-flow/commit/1ae52753dda35ee59adef14481831444c68f699a))
* **api:** drop CORS middleware and the X-Powered-By header ([f5162da](https://github.com/tmnrtn/simple-cash-flow/commit/f5162dac4fca296f9eda6013bf4b2902ec1b0598))
* **web:** associate form labels with their controls; resolve Sonar smells ([cc23d7c](https://github.com/tmnrtn/simple-cash-flow/commit/cc23d7c17edf5456c955356567af819b7569efc4))

## [1.3.0](https://github.com/tmnrtn/simple-cash-flow/compare/v1.2.0...v1.3.0) (2026-07-22)


### Features

* mark individual occurrences of recurring transactions as handled ([2ed208c](https://github.com/tmnrtn/simple-cash-flow/commit/2ed208c41e99cef9be09f8212792937f920e0ff8))
* warn when the forecast's balance anchor is stale ([511f689](https://github.com/tmnrtn/simple-cash-flow/commit/511f6893bc2b9c51f28561b6106a9abfecfdfa62))


### Bug Fixes

* store money as exact NUMERIC(12,2) instead of REAL ([d358ccb](https://github.com/tmnrtn/simple-cash-flow/commit/d358ccb663d5f325bfeef870a330da4e913d5b52))

## [1.2.0](https://github.com/tmnrtn/simple-cash-flow/compare/v1.1.0...v1.2.0) (2026-07-22)


### Features

* list recurring transactions by their next due date ([e3c55f7](https://github.com/tmnrtn/simple-cash-flow/commit/e3c55f7e1e6d05238bf7dc0932d95ca94428a1b0))
* list recurring transactions by their next due date ([22d3903](https://github.com/tmnrtn/simple-cash-flow/commit/22d39032ae407804dbc53b5fbe91ac2490d36c4f))

## [1.1.0](https://github.com/tmnrtn/simple-cash-flow/compare/v1.0.0...v1.1.0) (2026-07-22)


### Features

* add weekly/quarterly/annual recurrence and an optional end date ([713022c](https://github.com/tmnrtn/simple-cash-flow/commit/713022c770e74eac1740da645e76280765ad7a2f))
* **api:** request validation and consistent error handling ([7e488a9](https://github.com/tmnrtn/simple-cash-flow/commit/7e488a94705bf718e5375a90303a61499fbe2f6b))
* **api:** validate request bodies and centralise error handling ([13de444](https://github.com/tmnrtn/simple-cash-flow/commit/13de4444b3666ac9fad972cfa7c57dc2566c7112))
* configurable currency/locale + CSV import/export ([29a7741](https://github.com/tmnrtn/simple-cash-flow/commit/29a7741b032c1de568592ccf8c5fcb1853dd247e))
* CSV import and export of transactions ([0952e30](https://github.com/tmnrtn/simple-cash-flow/commit/0952e302a79cdd575b16fa56c06bcfb86a576958))
* make currency and locale configurable ([37d6a90](https://github.com/tmnrtn/simple-cash-flow/commit/37d6a90aee4cf8a53dab6b136a2236cd76c934a2))
* weekly/quarterly/annual recurrence + optional end date ([b476d0e](https://github.com/tmnrtn/simple-cash-flow/commit/b476d0e52f3cd58711b929eb7429073197aad56a))

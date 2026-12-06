# Test Scenarios – Pazaryeri E-Commerce Application

## 1. Product Management

| ID | Test Scenario | Priority |
|---|---|---|
| TS-001 | Kullanıcı ürün listesini görüntüleyebilmelidir. | High |
| TS-002 | Kullanıcı bir ürünün detaylarını görüntüleyebilmelidir. | High |
| TS-003 | Kullanıcı ürünleri kategorilerine göre filtreleyebilmelidir. | Medium |
| TS-004 | Kullanıcı ürün araması yapabilmelidir. | High |
| TS-005 | Kullanıcı geçersiz bir ürün ID'si ile ürün detayına erişememelidir. | Medium |

## 2. Shopping Cart

| ID | Test Scenario | Priority |
|---|---|---|
| TS-006 | Kullanıcı ürünü sepete ekleyebilmelidir. | High |
| TS-007 | Kullanıcı sepetindeki ürünleri görüntüleyebilmelidir. | High |
| TS-008 | Kullanıcı sepetindeki ürün miktarını değiştirebilmelidir. | High |
| TS-009 | Kullanıcı sepetinden ürün çıkarabilmelidir. | High |
| TS-010 | Kullanıcı boş sepet ile ödeme işlemine devam edememelidir. | High |

## 3. User Authentication

| ID | Test Scenario | Priority |
|---|---|---|
| TS-011 | Yeni kullanıcı hesap oluşturabilmelidir. | High |
| TS-012 | Kayıtlı kullanıcı doğru bilgilerle giriş yapabilmelidir. | High |
| TS-013 | Kullanıcı hatalı giriş bilgileriyle giriş yapamamalıdır. | High |
| TS-014 | Yetkisiz kullanıcı korumalı işlemleri gerçekleştirememelidir. | High |

## 4. Order Management

| ID | Test Scenario | Priority |
|---|---|---|
| TS-015 | Kullanıcı geçerli sepet içeriğiyle sipariş oluşturabilmelidir. | High |
| TS-016 | Sistem sipariş toplam tutarını doğru hesaplamalıdır. | High |
| TS-017 | Sistem kargo ücretini doğru hesaplamalıdır. | Medium |
| TS-018 | Kullanıcı kendi siparişlerini görüntüleyebilmelidir. | High |
| TS-019 | Kullanıcı başka bir kullanıcının siparişine erişememelidir. | High |
| TS-020 | Stok miktarı yetersiz olduğunda sipariş oluşturulamamalıdır. | High |

## 5. Coupon and Favorites

| ID | Test Scenario | Priority |
|---|---|---|
| TS-021 | Kullanıcı geçerli kuponu uygulayabilmelidir. | Medium |
| TS-022 | Sistem geçersiz kuponu reddetmelidir. | Medium |
| TS-023 | Kullanıcı ürünleri favorilerine ekleyebilmelidir. | Medium |
| TS-024 | Kullanıcı favorilerini görüntüleyebilmelidir. | Medium |

## 6. API Testing

| ID | Test Scenario | Priority |
|---|---|---|
| TS-025 | API geçerli ürün isteğine başarılı yanıt vermelidir. | High |
| TS-026 | API bulunamayan endpoint için 404 yanıtı vermelidir. | High |
| TS-027 | API desteklenmeyen HTTP metodu için 405 yanıtı vermelidir. | Medium |
| TS-028 | API geçersiz veya eksik verileri reddetmelidir. | High |
| TS-029 | API yetkilendirme gerektiren işlemleri korumalıdır. | High |
| TS-030 | API geçersiz sipariş verileriyle sipariş oluşturulmasını engellemelidir. | High |

## 7. Database and Security

| ID | Test Scenario | Priority |
|---|---|---|
| TS-031 | Sipariş bilgileri veritabanına doğru kaydedilmelidir. | High |
| TS-032 | Stok değişiklikleri veritabanına doğru yansıtılmalıdır. | High |
| TS-033 | SQL Injection girişimleri güvenli şekilde engellenmelidir. | High |
| TS-034 | Yetkisiz kullanıcı ürün yönetimi işlemlerini gerçekleştirememelidir. | High |

## 8. Test Scenario Summary

- Total Test Scenarios: 34
- High Priority: Critical business flows, authentication, orders and security
- Medium Priority: Supporting features and additional validations

**Note:** These scenarios define the planned test coverage. Each scenario will be expanded into detailed test cases and executed in later testing stages.
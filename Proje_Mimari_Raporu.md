# Multi-Tenant SaaS Platformu Teknik Mimari Raporu

## 1. Proje Özeti
Bu çalışma, modern yazılım mimarisi prensiplerine (Multi-tenancy, Polyglot Persistence, Rate Limiting) dayalı bir SaaS (Hizmet Olarak Yazılım) altyapısıdır. Sistem, farklı kurumsal müşterilerin (Tenants) aynı altyapıyı güvenli ve izole bir şekilde kullanmasını sağlar.

## 2. Veritabanı Mimarisi ve Teknoloji Seçimleri
Projede her veri tipi için en optimize veritabanı seçilerek yüksek performans ve ölçeklenebilirlik hedeflenmiştir.

### 2.1 MongoDB (Ana Veri Deposu)
*   **Kullanım Alanı:** Kiracı bilgileri, API anahtarları, faturalar ve müşteri verileri.
*   **İzolasyon Stratejisi:** Proje hem **Shared Collection** (tenant_id bazlı) hem de **Dedicated Database** (Enterprise müşteriler için ayrı fiziksel veritabanı) modellerini desteklemektedir.

### 2.2 Redis (Hız ve Güvenlik Katmanı)
*   **Kullanım Alanı:** API Rate Limiting (Sliding Window), API Key Cache ve Revocation Blacklist.
*   **Performans:** Lua script kullanımı ile saniyede milyonlarca atomik kontrol milisaniye altında gerçekleştirilir.

### 2.3 ScyllaDB (Metrik ve Analitik Deposu)
*   **Kullanım Alanı:** API çağrı logları, kullanım istatistikleri ve "Noisy Neighbor" tespiti.
*   **Optimizasyon:** Veriler ingest edilirken 100 event veya 1s flush buffer'ı ile batch halinde yazılır, böylece sistem üzerindeki I/O yükü minimize edilir.

## 3. Kritik Teknik Analiz (Production Readiness)

### 3.1 Tenant Isolation Guarantee (İzolasyon Garantisi)
Sistemde iki katmanlı izolasyon uygulanır:
1.  **Dedicated DB Mode (Enterprise):** Kiracıya özel MongoDB veritabanı oluşturulur. Bu, verinin fiziksel olarak ayrılmasını sağlar ve "Cross-tenant leak" riskini sıfıra indirir.
2.  **Shared Collection Mode (Pro/Free):** Tüm veriler tek koleksiyonda `tenant_id` ile filtrelenir. Uygulama katmanında `getContactModel` gibi wrapper fonksiyonlar ile her sorguya otomatik `tenant_id` enjekte edilerek veri güvenliği garanti altına alınır.

### 3.2 Rate Limit & Noisy Neighbor (Ölçeklenebilirlik)
*   **Redis Cluster:** Sistem büyüdüğünde Redis Cluster moduna geçilerek rate limit yükü sharding ile dağıtılabilir.
*   **Fair Queuing:** Noisy neighbor tespiti sayesinde platform kaynaklarının %30'undan fazlasını tüketen kiracılar otomatik olarak kısıtlanarak diğer kiracıların (SLA) kalitesi korunur.
*   **Circuit Breaker:** Aşırı yük durumunda sistem kendini korumaya alarak (fail-closed) veritabanı çöküşlerini engeller.

### 3.3 KVKK/GDPR & Data Residency
*   **Data Residency:** MongoDB'deki `data_residency` alanı sayesinde kiracı verileri lokasyon bazlı (örn. TR-West, EU-Central) cluster'larda saklanabilir.
*   **Right to Erasure:** Soft-delete (30 gün retain) politikası ile veriler KVKK gereği geri döndürülebilir şekilde silinir, 30 gün sonunda purge cron'u ile fiziksel olarak imha edilir.
*   **Veri Koruması:** Kişisel veriler (email, telefon) SHA-256 ile hash'lenerek saklanmakta, API key'ler asla düz metin olarak veritabanında tutulmamaktadır.

## 4. Güvenlik Politikası
*   **Dual Auth:** Platform yönetimi için JWT (JSON Web Token), kiracı API kullanımı için ise API Key + IP Whitelist kontrolü uygulanır.
*   **Key Rotation:** Güvenlik ihlallerini önlemek için 24 saatlik overlap (üst üste binme) süresi ile API anahtarı rotasyonu desteklenir.

---
*Bu rapor projenin teknik yetkinliğini ve modern teknoloji stack kullanımını belgelemektedir.*

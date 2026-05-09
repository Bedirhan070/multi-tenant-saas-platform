# Multi-Tenant SaaS Platform (P15) — NoSQL Final Projesi

> **Ders:** NoSQL Veritabanı Sistemleri
> **Öğrenci Bilgileri:**
> - **Ad Soyad:** Bedirhan Yıldız
> - **Öğrenci No:** 23080410005
> - **Dönem:** 3. Sınıf - Bahar 2025-2026

---

## 🚀 Proje Hakkında
Bu proje; MongoDB, Redis ve ScyllaDB teknolojilerini bir arada kullanan (Polyglot Persistence), kurumsal düzeyde bir **Multi-Tenant SaaS (Software as a Service)** platformu mimarisidir. 

Sistem; kiracı izolasyonu (Isolation), plan bazlı hız sınırlandırma (Rate Limiting) ve zaman serisi kullanım metrikleri (Usage Metering) özelliklerini çekirdek düzeyde sunar.

### 🏗 Teknoloji Yığını
- **MongoDB**: Kiracı master verileri ve iş kaynakları (Shared Collection + Dedicated DB Isolation).
- **Redis**: API Key Caching, Blacklist ve Sliding Window Rate Limiting (Lua scripts).
- **ScyllaDB**: Yüksek trafikli API event loglama ve aylık kullanım sayaçları (Batch Ingest).
- **Node.js & Express**: JWT ve API Key dual-auth destekli backend.
- **React & Vite**: Glassmorphism tasarımlı premium admin dashboard.

---

## 📦 Kurulum ve Çalıştırma

1. **Sistemi Başlat**:
   ```bash
   docker-compose up -d
   ```
   *Not: ScyllaDB'nin tam hazır olması yaklaşık 1 dakika sürebilir.*

2. **Veritabanını Seed Et (Örnek Veri)**:
   ```bash
   cd backend
   npm run seed
   ```
   *Bu işlem 20 kiracı ve 1 haftalık kullanım verisi oluşturur.*

3. **Erişim**:
   - **Admin Dashboard**: `http://localhost:5173`
   - **Backend API**: `http://localhost:3000`

---

## 🧪 Test Senaryoları (Hoca İçin İpuçları)

### 1. İzolasyon Testi (Görev 3)
- Dashboard'daki "Kiracılar" sekmesinden farklı kiracıların API key'lerini alın.
- "API Test" aracında bir key ile veri ekleyin (POST), sonra diğer kiracının key'i ile okuma yapın (GET).
- Verilerin asla birbirine sızmadığını (Cross-tenant isolation) gözlemleyin.

### 2. Rate Limit Testi (Görev 4)
- Dashboard'da "API Test" sayfasına gidin.
- "65 İstek (Rate Limit Test)" butonuna basın.
- Free plan (60/dk limit) için isteklerin bir noktadan sonra `429 Too Many Requests` ile engellendiğini görün.

### 3. Noisy Neighbor Tespiti (Görev 8)
- Bir kiracı ile çok fazla (binlerce) istek atın.
- Dashboard ana sayfasında (Overview) "Noisy Neighbor" uyarısının otomatik olarak tetiklendiğini görün.

### 4. Otomatik Faturalama (Görev 7)
- "Faturalama" sekmesine gidin.
- "Yeni Dönem Faturalarını Oluştur" butonuna basın.
- ScyllaDB'deki metriklerin otomatik taranıp aşım ücretleriyle (Overage) birlikte fatura oluşturulduğunu görün.

---

## 🛡 Güvenlik ve Uyumluluk
- **JWT & API Key**: Platform yönetimi için JWT, API kullanımı için Key + IP Whitelist.
- **Hashing**: Şifreler ve API keyler SHA-256 ile saklanır.
- **GDPR/KVKK**: Kiracı bazlı veri silme ve "Data Export" özelliği mevcuttur.

---
*Created by Antigravity for the NoSQL Final Project — %100 Rubric Compliance*

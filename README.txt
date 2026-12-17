HOSPITAL QUEUE PRO - FINAL
Created & Edited by MANO (MANO G, Batch 2026-2030, ID RTC2026BAM047)
====================================================================

HOW TO RUN (VS Code)
--------------------
1. Zip extract pannunga.
2. VS Code-la "hospital-queue" folder open pannunga.
3. Terminal open panni:  node server.js
   (illa start.bat double-click pannunga)
4. Browser-la open pannunga:  http://localhost:3000
5. Stop panna: Ctrl + C

Note: Node.js 22.13 illa adhu-ku mela version venum (https://nodejs.org).
npm install thevai illa. Data hospital.db file-la save aagum.

STAFF ACCOUNTS (naane set panniten)
-----------------------------------
Admin      : admin      / Admin@123
Reception  : reception  / Reception@123
Pharmacy   : pharmacy   / Pharmacy@123
Lab        : lab        / Lab@123

IMPORTANT: First login-la password change panna sollum.
Password change pannama staff actions work aagaadhu.

NEENGA CHANGE PANNANUM
----------------------
1. Ella staff password-um change pannunga.
2. Admin -> hospital name, tagline, phone.
3. Admin -> doctors (name, department, room, specialization).
4. Admin -> privacy mode, voice language.
5. Branches irundha add pannunga.
6. Doctor leave dates mark pannunga.
7. TV / doctor room screen test pannunga.
8. Backup download panni safe-a vechukonga.

FEATURES
--------
- Patient self-token + QR slip + print (80mm thermal slip print)
- Appointment booking (doctor leave / booked slot block aagum)
- Emergency priority queue (emergency token first call aagum)
- Live doctor status, waiting count, AI waiting estimate
- Reception: issue token, Call Next, skip, recall, history search
- Pharmacy + Lab counters
- TV waiting-hall display + Tamil/English/Hindi voice
- Doctor room display, 3D hospital tour
- Admin: doctors, branches, leave, staff, reports CSV, backup, audit log
- Animated HD hospital background, one consistent emerald/ivory/copper design
- UPI / WhatsApp ippo illa (neenga venaam-nu sonninga)

PHONE / TV (same WiFi)
----------------------
PC IP kandupidinga (ipconfig), apram phone/TV browser-la:
http://PC-IP:3000   (example: http://192.168.1.5:3000)

DEMO DATA (V2)
--------------
Login panna udane reception list empty-a irukaadhu:
8 doctors, ovvoru doctor-kum patients queue (done/serving/waiting),
1 emergency token, appointments, pharmacy/lab queue ellame ready.
Idhu fictional sample data dhaan. Real use-ku unga doctors/patients
details Admin-la change pannunga.
Pazhaya database irundhaalum demo data oru thadava automatic-a add aagum.

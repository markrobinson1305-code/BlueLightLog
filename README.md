## EAS build & OTA update cheatsheet

### Branch mapping

- **development build profile** → `dev` update branch  
- **preview build profile** → `preview` update branch (Play internal testing)  
- **production build profile** → `production` update branch (live users)

### Common commands

- **Dev build (installed directly on device)**  
  ```bash
  eas build --platform android --profile development 
  ```

- **Internal testing build (Play internal, production-like)**  
  ```bash
  eas build --platform android --profile preview --auto-submit
  ```

- **Production build (for real release)**  
  ```bash
  eas build --platform android --profile production --auto-submit
  ```

- **Push JS-only OTA update to internal testers**  
  ```bash
  eas update --branch preview --message "Bugfixes"
  ```

- **Push JS-only OTA update to production users**  
  ```bash
  eas update --branch production --message "Bugfixes"
  ```


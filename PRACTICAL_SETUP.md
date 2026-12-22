# Practical video question: setup guide

## A. Create the S3 bucket
1. AWS Console > S3 > **Create bucket**.
2. Name: for example `yourcollege-exam-videos` (no dots in the name). Region: **ap-south-1 (Mumbai)**.
3. Keep **Block all public access ON**. Videos are opened through temporary signed links.
4. Enable **Bucket Versioning**, then create the bucket.
5. Open the bucket > **Permissions** > **Cross-origin resource sharing (CORS)** > Edit, and paste
   (replace the address with your portal's exact address, without a trailing slash):

```json
[
  {
    "AllowedOrigins": ["https://exam.yourdomain.com"],
    "AllowedMethods": ["POST"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

## B. Give the server permission
1. IAM > **Policies** > Create policy > JSON (replace `YOUR-BUCKET`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:GetObjectVersion"],
      "Resource": "arn:aws:s3:::YOUR-BUCKET/practical/*"
    }
  ]
}
```

2. IAM > **Roles**. If your EC2 instance already has a role, attach this policy to it.
   Otherwise create a role (trusted service: EC2), attach the policy, then
   EC2 > your instance > Actions > Security > **Modify IAM role**.
3. Let Docker containers read that role (run once, from AWS CloudShell):

```bash
aws ec2 modify-instance-metadata-options --instance-id i-XXXXXXXX \
  --http-endpoint enabled --http-put-response-hop-limit 2 --region ap-south-1
```

No AWS access keys are needed in the code or in `.env`.

If the portal does **not** run on EC2, create an IAM user with the same policy and add
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` to the `attempt-service` environment in `compose.yaml`,
with the values in `.env`. Never commit them to GitHub.

## C. Configure and deploy
1. **Back up your database and code first.**
2. In the `.env` file next to `compose.yaml`:

```
AWS_REGION=ap-south-1
S3_BUCKET=yourcollege-exam-videos
```

   `S3_BUCKET` is shared with the existing import/export backups. If you already use a bucket, you can keep it
   and apply steps A4, A5 and B to that bucket.
3. Using a region other than ap-south-1? Change the S3 address in `frontend/nginx.conf`
   (the `connect-src` part of the Content-Security-Policy line).
4. Run `docker compose up -d --build`. The two new database tables are created automatically.

## D. Use it
1. Create the exam as usual with **29** questions, so the practical is number 30.
2. Admin menu > **Practical** > select the exam > tick the box > enter the 5 questions > **Save**.
   Do this before the exam starts.
3. Test with one dummy student and a real video before the actual exam.
4. After the exam, use **Watch** or **Download** on the same page. MP4 plays in the browser;
   AVI, MKV and some MOV files may need to be downloaded.

## E. How it behaves
- File name: first name and surname from the student's account, e.g. `Rahul_Sharma.mp4`.
  In S3 it sits in `practical/<exam>/<student>/<upload>/`, so students with the same name never overwrite each other.
- A student can replace the video until they submit.
- If time runs out during an upload, it has 2 extra minutes to finish, as long as the tab stays open.
- The video is **not auto-marked**. Results, scores, exports and Live Monitor counts cover only the other questions.
- Exams without the box ticked look and work as before.

## F. Plan your network
100 students uploading 300 MB each is about 30 GB. On a shared 100 Mbps upload line that takes at least
40 minutes. Ask students to record at 720p and keep videos short.

## If something fails
| Message | Check |
|---|---|
| "Video storage is not configured" | `S3_BUCKET` in `.env`, then redeploy |
| "Network error while uploading" | CORS address (A5) and region in `nginx.conf` (C3) |
| "Storage rejected the upload (status 403)" | IAM policy and role (B) |
| "The video did not reach storage" | `s3:GetObject` permission (B1) |

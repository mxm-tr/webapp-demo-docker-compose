
# 1. Kubernetes deployment

## 1. Nodes installation

### For all nodes

Prerequisites: Ubuntu 24.04


```
# Uncomment the next line to enable packet forwarding for IPv4 /etc/sysctl.conf
net.ipv4.ip_forward=1

sysctl -p
```

```bash
sudo apt-get update
sudo apt install containerd

sudo apt-get install -y apt-transport-https ca-certificates curl gpg

curl -fsSL https://pkgs.k8s.io/core:/stable:/v1.37/deb/Release.key | sudo gpg --dearmor -o /etc/apt/keyrings/kubernetes-apt-keyring.gpg
echo 'deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/v1.37/deb/ /' | sudo tee /etc/apt/sources.list.d/kubernetes.list
sudo apt-get update
sudo apt-get install -y kubelet kubeadm kubectl
sudo apt-mark hold kubelet kubeadm kubectl

# Configure the following
cat /etc/default/kubelet 
KUBELET_EXTRA_ARGS="--cloud-provider=external"

systemctl daemon-reload
sudo systemctl enable --now kubelet
```

### For the first controlplane nodes


Check that the service cidr doesnt conflict with any of your own subnets'.

```bash
kubeadm init --control-plane-endpoint MY_PUBLIC_ADDRESS --pod-network-cidr --service-cidr 10.96.0.0/12

kubectl taint nodes --all node-role.kubernetes.io/control-plane-
kubectl label nodes --all node.kubernetes.io/exclude-from-external-load-balancers-
```

### For the worker nodes

On the controlplane, run;

```bash
kubeadm token create --print-join-command
```

Run the generated command on the new worker node

## 2. Deploy the CNI, CCM and the CSI plugin

### Install the CNI

```bash
kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.33.1/manifests/calico.yaml
```

Find the CIDR used by Calico:

```bash
kubectl get ippools.crd.projectcalico.org -o yaml | grep cidr
```

```bash
kubectl edit configmap kube-proxy -n kube-system
```

In the embedded `config.conf`, change `clusterCIDR: ""` with the value from the previous command (e.g:  `clusterCIDR: "192.168.0.0/16"`)

```bash
kubectl rollout restart daemonset/kube-proxy -n kube-system
```

### Install the CSI and the CCM

```bash
kubectl -n kube-system  create secret generic digitalocean --from-literal=access-token=dop_
```

```bash
kubectl apply -f https://raw.githubusercontent.com/digitalocean/digitalocean-cloud-controller-manager/refs/heads/master/releases/digitalocean-cloud-controller-manager/v0.1.73.yml

kubectl apply -fhttps://raw.githubusercontent.com/digitalocean/csi-digitalocean/master/deploy/kubernetes/releases/csi-digitalocean-v4.22.0/{crds.yaml,driver.yaml,snapshot-controller.yaml}
```

# 2. Deploy an ingress controller

```bash
helm upgrade --install traefik traefik/traefik --create-namespace -n traefik
```

# 3. Configure wildcard DNS

Get Traefik's public IP:

```bash
kubectl get service traefik -n traefik -o wide
```

In the DNS zone for `mxmtr.ovh`, create an `A` record named `*.tastycrousty67` pointing to that IP. This routes branch URLs such as `<branch>-<hash>.tastycrousty67.mxmtr.ovh` to Traefik.

# 4. Install Cert-Manager and configure HTTP-01

The root domain also needs to resolve to Traefik. Point `tastycrousty67.mxmtr.ovh` to Traefik's public IP with an `A` record, or to the load balancer's hostname with a `CNAME`. DNS targets must be hostnames or IP addresses, not `http://` URLs or paths, and must point to Traefik rather than back to the same domain.

Install Cert-Manager:

```bash
helm repo add jetstack https://charts.jetstack.io
helm repo update
helm upgrade --install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace \
  --set crds.enabled=true
```

Create both Let's Encrypt ClusterIssuers. Replace the email with an address you monitor. Use staging first to validate the HTTP-01 challenge; staging certificates are not trusted by browsers.

```bash
kubectl apply -f - <<'EOF'
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-staging
spec:
  acme:
    email: you@example.com
    server: https://acme-staging-v02.api.letsencrypt.org/directory
    privateKeySecretRef:
      name: letsencrypt-staging-account-key
    solvers:
      - http01:
          ingress:
            ingressClassName: traefik
---
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    email: you@example.com
    server: https://acme-v02.api.letsencrypt.org/directory
    privateKeySecretRef:
      name: letsencrypt-prod-account-key
    solvers:
      - http01:
          ingress:
            ingressClassName: traefik
EOF
```

Set the GitHub `kubeadm-staging` environment variable `CERT_MANAGER_ISSUER` to `letsencrypt-staging` while testing, then change it to `letsencrypt-prod` once issuance succeeds. The `main` branch Ingress requests a certificate for `tastycrousty67.mxmtr.ovh` and stores it in `main-domain-tls`. Cert-Manager's HTTP-01 solver creates a temporary Traefik Ingress; make sure public traffic on port 80 reaches Traefik. Branch-specific hostnames remain HTTP-only.

# 5. Deploy the application

The workflow uses a dedicated ServiceAccount that can manage application resources only in the `tasty-crousty` namespace. Bootstrap the namespace, ServiceAccount, Role, and RoleBinding once using an administrator account:

```bash
kubectl create namespace tasty-crousty
kubectl apply -f - <<'EOF'
apiVersion: v1
kind: ServiceAccount
metadata:
  name: github-actions-deployer
  namespace: tasty-crousty
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: github-actions-deployer
  namespace: tasty-crousty
rules:
  - apiGroups: [""]
    resources: ["configmaps", "persistentvolumeclaims", "pods", "secrets", "services", "serviceaccounts"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
  - apiGroups: ["apps"]
    resources: ["deployments", "replicasets", "statefulsets"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
  - apiGroups: ["networking.k8s.io"]
    resources: ["ingresses", "networkpolicies"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
  - apiGroups: ["policy"]
    resources: ["poddisruptionbudgets"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: github-actions-deployer
  namespace: tasty-crousty
subjects:
  - kind: ServiceAccount
    name: github-actions-deployer
    namespace: tasty-crousty
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: github-actions-deployer
EOF
```

Create a long-lived token Secret for this ServiceAccount. The token is sensitive; rotate it periodically and immediately if exposed:

```bash
kubectl apply -f - <<'EOF'
apiVersion: v1
kind: Secret
metadata:
  name: github-actions-deployer-token
  namespace: tasty-crousty
  annotations:
    kubernetes.io/service-account.name: github-actions-deployer
type: kubernetes.io/service-account-token
EOF
```

Create three GitHub Actions secrets under **Settings → Secrets and variables → Actions**. Run each command and save its output under the matching secret name:

```bash
kubectl -n tasty-crousty get secret github-actions-deployer-token \
  -o jsonpath='{.data.token}' | base64 --decode

kubectl config view --minify \
  -o jsonpath='{.clusters[0].cluster.server}'

kubectl -n tasty-crousty get secret github-actions-deployer-token \
  -o jsonpath='{.data.ca\.crt}' | base64 --decode
```

Use the outputs for `KUBE_TOKEN`, `KUBE_SERVER`, and `KUBE_CA_CERT`, respectively. `KUBE_CA_CERT` is the PEM-encoded cluster CA certificate; the workflow embeds it into the generated kubeconfig. Ensure the API server URL is reachable from GitHub-hosted runners and covered by the API server's TLS certificate.

Test that the deployment token can reach the API server and create deployments in its namespace:

```bash
KUBE_TOKEN="$(kubectl -n tasty-crousty get secret github-actions-deployer-token -o jsonpath='{.data.token}' | base64 --decode)"
KUBE_SERVER="$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')"
CA_FILE="$(mktemp)"
kubectl -n tasty-crousty get secret github-actions-deployer-token \
  -o jsonpath='{.data.ca\.crt}' | base64 --decode > "$CA_FILE"

kubectl --server="$KUBE_SERVER" \
  --certificate-authority="$CA_FILE" \
  --token="$KUBE_TOKEN" \
  auth can-i create deployments --namespace=tasty-crousty
```

The command should print `yes`.

<?php
/** Render the actual customer template with synthetic documents. */
define('ABSPATH', __DIR__);
class WC_Order { function get_id() { return 42; } function get_order_number() { return "10482"; } function get_date_created() { return null; } function get_formatted_order_total() { return 'R$ 250,00'; } function get_status() { return $GLOBALS['order_status'] ?? 'processing'; } }
function gstore_account_order_progress($order) { return ['tone'=>$order->get_status() === 'cancelled' ? 'danger' : 'info', 'label'=>$order->get_status() === 'cancelled' ? 'Cancelado' : $GLOBALS['stage']]; }
function wp_kses_post($value) { return $value; }
function gstore_get_order_fulfillment_stage($order) { return $GLOBALS['stage']; }
function gstore_get_order_fulfillment_documents($order) { return [['id'=>'a', 'doc_type'=>'documento_geral', 'filename'=>'fixture.pdf', 'label'=>'Fixture', 'status'=>$GLOBALS['doc_status'], 'private_document_id'=>123, 'storage_path'=>'SECRET_PATH']]; }
function gstore_get_order_required_documents($order) { return []; }
function gstore_get_order_doc_profile($order) { return 'none'; }
function esc_attr($value) { return htmlspecialchars((string)$value, ENT_QUOTES); }
function esc_html($value) { return esc_attr($value); }
function esc_html_e($value, $domain = '') { echo esc_html($value); }
function esc_html__($value, $domain = '') { return esc_html($value); }
function esc_url($value) { return esc_attr($value); }
function home_url($path) { return 'https://example.test' . $path; }
function wp_json_encode($value) { return json_encode($value); }
function do_action(...$args) {}
function wc_get_account_endpoint_url($endpoint) { return home_url('/account/' . $endpoint . '/'); }
function gstore_account_support_url() { return home_url('/account/?gstore_account_view=atendimento'); }
foreach (['aguardando_documentacao'=>'pending', 'processando_documentacao'=>'pending', 'documentacao_negada'=>'rejected', 'documentacao_verificada'=>'approved', 'preparando_entrega'=>'approved', 'enviado'=>'approved'] as $stage => $doc_status) {
    $order = new WC_Order();
    ob_start();
    require dirname(__DIR__) . '/woocommerce/myaccount/view-order.php';
    $html = ob_get_clean();
    if (!str_contains($html, 'account-detail-summary') || !str_contains($html, 'R$ 250,00')) throw new RuntimeException('Missing order identification summary');
    if (!str_contains($html, 'aria-current="step"') || !str_contains($html, 'Pedido #10482') || !str_contains($html, 'gstore_account_view=atendimento')) throw new RuntimeException('Missing order navigation or accessible current stage');
    if (str_contains($html, 'SECRET_PATH') || str_contains($html, 'private_document_id')) throw new RuntimeException('Private fields exposed');
    if (substr_count($html, 'class="gstore-fulfillment-timeline__step ') !== 7) throw new RuntimeException('Rejection became an extra mandatory step');
    if ($stage === 'documentacao_negada' && (!str_contains($html, 'is-current is-rejected') || !str_contains($html, 'Entre em contato com o atendente'))) throw new RuntimeException('Missing rejection message');
    if ($stage === 'processando_documentacao' && (!str_contains($html, 'Verificando documentação') || !str_contains($html, 'id="gstore-fulfillment-upload"'))) throw new RuntimeException('Missing verification upload');
    if ($stage === 'documentacao_verificada' && (str_contains($html, 'id="gstore-fulfillment-upload"') || !str_contains($html, 'Em breve iniciaremos a preparação') || str_contains($html, 'Estamos preparando a entrega'))) throw new RuntimeException('Verified documentation display incorrect');
    if ($stage === 'preparando_entrega' && (str_contains($html, 'id="gstore-fulfillment-upload"') || !str_contains($html, 'Documentação aprovada'))) throw new RuntimeException('Preparation display incorrect');
}
class FulfillmentPickupFixture { static function get_fulfillment_data($id) { return ['stages'=>['processando_pagamento'=>'Processando pagamento', 'pronto_retirada'=>'Pronto para retirada na loja', 'retirado'=>'Retirado']]; } }
class_alias(FulfillmentPickupFixture::class, 'GStore\\Services\\Fulfillment_Service');
$stage = 'pronto_retirada'; $doc_status = 'approved';
ob_start(); require dirname(__DIR__) . '/woocommerce/myaccount/view-order.php'; $pickup = ob_get_clean();
if (substr_count($pickup, 'class="gstore-fulfillment-timeline__step ') !== 3 || !str_contains($pickup, 'Pronto para retirada na loja') || str_contains($pickup, 'Preparando Entrega')) throw new RuntimeException('Plugin pickup branch was replaced');
$order_status = 'cancelled'; $stage = 'pagamento_confirmado';
ob_start(); require dirname(__DIR__) . '/woocommerce/myaccount/view-order.php'; $cancelled = ob_get_clean();
if (!str_contains($cancelled, 'Cancelado') || str_contains($cancelled, 'gstore-fulfillment-timeline__step') || str_contains($cancelled, 'id="gstore-fulfillment-upload"') || !str_contains($cancelled, 'Documentos Enviados')) throw new RuntimeException('Cancelled order still shows stale payment timeline or hides existing documents');
echo "PASS: customer template renders fulfillment and cancellation without stale progress or private vault fields.\n";
